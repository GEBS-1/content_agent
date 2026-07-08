import { prisma } from '@prepromo/database';
import type { RouterAIClient, RouterAIVideoClient } from '@prepromo/ai-core';
import { defaultVideoStoragePath } from '@prepromo/ai-core';
import { mediaPromptsPrompt } from '@prepromo/prompts';
import { DEFAULT_PERSONALITY } from '@prepromo/agent-personality';

export interface MediaAgentConfig {
  model?: string;
  promptsPerDraft?: number;
  videosToRender?: number;
  videoModel?: string;
}

export interface MediaAgentResult {
  draftId: string | null;
  created: number;
  rendered: number;
  skipped: boolean;
  reason?: string;
}

interface GeneratedMediaPrompt {
  title: string;
  type: 'VIDEO_PROMPT' | 'IMAGE_PROMPT';
  prompt: string;
}

export class MediaAgent {
  private readonly model: string;
  private readonly promptsPerDraft: number;
  private readonly videosToRender: number;

  constructor(
    private readonly routerAI: RouterAIClient,
    private readonly videoClient?: RouterAIVideoClient,
    config: MediaAgentConfig = {},
  ) {
    this.model = config.model ?? DEFAULT_PERSONALITY.defaultModel;
    this.promptsPerDraft = config.promptsPerDraft ?? 3;
    this.videosToRender = config.videosToRender ?? 1;
  }

  async run(draftId?: string): Promise<MediaAgentResult> {
    const draft = draftId
      ? await prisma.contentDraft.findFirst({
          where: { id: draftId, status: 'APPROVED' },
        })
      : await prisma.contentDraft.findFirst({
          where: {
            status: 'APPROVED',
            mediaAssets: { none: {} },
          },
          orderBy: { updatedAt: 'desc' },
        });

    if (!draft) {
      return { draftId: null, created: 0, rendered: 0, skipped: true, reason: 'No approved draft without media' };
    }

    const generated = await this.generatePrompts(draft.title, draft.body);
    let created = 0;
    let rendered = 0;

    const videoAssets = [];

    for (const item of generated.slice(0, this.promptsPerDraft)) {
      const asset = await prisma.mediaAsset.create({
        data: {
          draftId: draft.id,
          type: item.type === 'IMAGE_PROMPT' ? 'IMAGE_PROMPT' : 'VIDEO_PROMPT',
          title: item.title,
          prompt: item.prompt,
          status: 'PROMPT',
        },
      });
      created++;
      if (item.type === 'VIDEO_PROMPT') {
        videoAssets.push(asset);
      }
    }

    if (this.videoClient && videoAssets.length > 0) {
      for (const asset of videoAssets.slice(0, this.videosToRender)) {
        const ok = await this.renderVideo(asset.id, asset.prompt, draft.id);
        if (ok) rendered++;
      }
    }

    return { draftId: draft.id, created, rendered, skipped: false };
  }

  private async renderVideo(assetId: string, prompt: string, draftId: string): Promise<boolean> {
    if (!this.videoClient) return false;

    await prisma.mediaAsset.update({
      where: { id: assetId },
      data: { status: 'GENERATING' },
    });

    try {
      const outputPath = defaultVideoStoragePath(draftId, assetId);
      const result = await this.videoClient.generateAndDownload({ prompt, aspectRatio: '9:16' }, outputPath);

      await prisma.mediaAsset.update({
        where: { id: assetId },
        data: {
          status: 'READY',
          filePath: result.filePath,
          providerJobId: result.jobId,
          error: null,
        },
      });
      return true;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      await prisma.mediaAsset.update({
        where: { id: assetId },
        data: { status: 'FAILED', error: errorMessage },
      });
      return false;
    }
  }

  private async generatePrompts(title: string, body: string): Promise<GeneratedMediaPrompt[]> {
    const response = await this.routerAI.chatCompletion({
      model: this.model,
      messages: [
        { role: 'system', content: 'Ты создаёшь промпты для AI-видео. Отвечай только JSON.' },
        { role: 'user', content: mediaPromptsPrompt({ title, body, count: this.promptsPerDraft }) },
      ],
      temperature: 0.8,
      maxTokens: 2048,
    });

    return parseJsonArray<GeneratedMediaPrompt>(response.content);
  }
}

function parseJsonArray<T>(content: string): T[] {
  const trimmed = content.trim();
  const jsonText = trimmed.startsWith('[') ? trimmed : trimmed.match(/\[[\s\S]*\]/)?.[0] ?? '[]';
  try {
    const parsed = JSON.parse(jsonText) as T[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
