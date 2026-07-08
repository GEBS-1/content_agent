import { prisma } from '@prepromo/database';
import { VKClient } from '@prepromo/integrations';

export interface PublisherAgentResult {
  draftId: string | null;
  vkPostId: number | null;
  skipped: boolean;
  reason?: string;
}

export interface PublisherConfig {
  vkAccessToken?: string;
  vkGroupId?: string;
}

export class PublisherAgent {
  private readonly vk: VKClient;
  private readonly groupId: string;

  constructor(config: PublisherConfig) {
    this.groupId = config.vkGroupId ?? '';
    this.vk = new VKClient({
      accessToken: config.vkAccessToken ?? '',
      groupId: this.groupId,
    });
  }

  async run(draftId?: string): Promise<PublisherAgentResult> {
    if (!this.vk.isConfigured()) {
      return {
        draftId: null,
        vkPostId: null,
        skipped: true,
        reason: 'VK not configured — set VK_ACCESS_TOKEN and VK_GROUP_ID in .env',
      };
    }

    const draft = draftId
      ? await prisma.contentDraft.findFirst({
          where: { id: draftId, status: 'APPROVED' },
          include: { mediaAssets: true, trend: true },
        })
      : await prisma.contentDraft.findFirst({
          where: {
            status: 'APPROVED',
            publishedPost: null,
          },
          include: { mediaAssets: true, trend: true },
          orderBy: { updatedAt: 'desc' },
        });

    if (!draft) {
      return {
        draftId: null,
        vkPostId: null,
        skipped: true,
        reason: 'No approved draft ready to publish',
      };
    }

    let message = `${draft.title}\n\n${draft.body}`;
    if (draft.trend?.sourceUrl) {
      message += `\n\n🔗 Источник: ${draft.trend.sourceUrl}`;
    }

    const videoAsset = draft.mediaAssets.find((a) => a.type === 'VIDEO_PROMPT' && a.filePath && a.status === 'READY');
    const videoPath = videoAsset?.filePath ?? undefined;

    const published = await prisma.publishedPost.upsert({
      where: { draftId: draft.id },
      create: {
        draftId: draft.id,
        vkGroupId: this.groupId,
        status: 'PENDING',
      },
      update: {},
    });

    try {
      const result = await this.vk.publishPost(message, videoPath);

      await prisma.$transaction([
        prisma.publishedPost.update({
          where: { id: published.id },
          data: {
            vkPostId: result.postId,
            status: 'PUBLISHED',
            publishedAt: new Date(),
            error: null,
          },
        }),
        prisma.contentDraft.update({
          where: { id: draft.id },
          data: { status: 'PUBLISHED' },
        }),
      ]);

      return { draftId: draft.id, vkPostId: result.postId, skipped: false };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      await prisma.publishedPost.update({
        where: { id: published.id },
        data: { status: 'FAILED', error: errorMessage },
      });
      throw error;
    }
  }
}
