import { prisma } from '@prepromo/database';
import type { RouterAIClient } from '@prepromo/ai-core';
import { editorialPostPrompt, rewritePostPrompt } from '@prepromo/prompts';
import { buildPersonalitySystemPrompt, DEFAULT_PERSONALITY } from '@prepromo/agent-personality';

export interface ContentAgentResult {
  draftId: string | null;
  trendId: string | null;
  skipped: boolean;
  reason?: string;
}

interface GeneratedPost {
  title: string;
  body: string;
  monetization?: string;
}

export class ContentAgent {
  constructor(
    private readonly routerAI: RouterAIClient,
    private readonly model: string = DEFAULT_PERSONALITY.defaultModel,
    private readonly minTrendScore: number = 7,
  ) {}

  async run(): Promise<ContentAgentResult> {
    const trend = await this.findNextTrend();
    if (!trend) {
      return { draftId: null, trendId: null, skipped: true, reason: 'No scored trends available' };
    }
    return this.createDraftFromTrend(trend);
  }

  async rewriteDraft(draftId: string, feedback?: string): Promise<ContentAgentResult> {
    const draft = await prisma.contentDraft.findUnique({
      where: { id: draftId },
      include: { trend: true },
    });

    if (!draft?.trend) {
      return { draftId: null, trendId: null, skipped: true, reason: 'Draft or trend not found' };
    }

    const generated = await this.generateRewrite(draft.trend, draft.title, draft.body, feedback);

    await prisma.contentDraft.update({
      where: { id: draftId },
      data: {
        title: generated.title,
        body: generated.body,
        monetizationPreview: generated.monetization ?? null,
        status: 'PENDING_REVIEW',
        reviewNote: feedback ? `Rewrite: ${feedback}` : 'Rewrite via Telegram',
      },
    });

    return { draftId, trendId: draft.trend.id, skipped: false };
  }

  async nextTopicFromDraft(draftId: string): Promise<ContentAgentResult> {
    const draft = await prisma.contentDraft.findUnique({ where: { id: draftId } });

    if (!draft) {
      return { draftId: null, trendId: null, skipped: true, reason: 'Draft not found' };
    }

    if (draft.status === 'PENDING_REVIEW') {
      await prisma.contentDraft.update({
        where: { id: draftId },
        data: { status: 'REJECTED', reviewNote: 'Skipped for another topic via Telegram' },
      });
    }

    const excludeTrendId = draft.trendId ?? undefined;
    const trend = await this.findNextTrend(excludeTrendId);
    if (!trend) {
      return { draftId: null, trendId: null, skipped: true, reason: 'No other scored trends available' };
    }

    return this.createDraftFromTrend(trend);
  }

  private async findNextTrend(excludeTrendId?: string) {
    return prisma.trend.findFirst({
      where: {
        status: 'SCORED',
        score: { gte: this.minTrendScore },
        ...(excludeTrendId ? { id: { not: excludeTrendId } } : {}),
      },
      orderBy: [{ score: 'desc' }, { discoveredAt: 'desc' }],
    });
  }

  private async createDraftFromTrend(trend: {
    id: string;
    headline: string;
    summary: string | null;
    sourceName: string;
    sourceUrl: string | null;
  }): Promise<ContentAgentResult> {
    const generated = await this.generatePost(trend);

    const draft = await prisma.$transaction(async (tx) => {
      const created = await tx.contentDraft.create({
        data: {
          trendId: trend.id,
          title: generated.title,
          body: generated.body,
          monetizationPreview: generated.monetization ?? null,
          status: 'PENDING_REVIEW',
        },
      });

      await tx.trend.update({
        where: { id: trend.id },
        data: { status: 'USED' },
      });

      return created;
    });

    return {
      draftId: draft.id,
      trendId: trend.id,
      skipped: false,
    };
  }

  private async generatePost(trend: {
    headline: string;
    summary: string | null;
    sourceName: string;
    sourceUrl: string | null;
  }): Promise<GeneratedPost> {
    const response = await this.routerAI.chatCompletion({
      model: this.model,
      messages: [
        { role: 'system', content: buildPersonalitySystemPrompt() },
        {
          role: 'user',
          content: editorialPostPrompt({
            headline: trend.headline,
            summary: trend.summary,
            sourceName: trend.sourceName,
            sourceUrl: trend.sourceUrl,
          }),
        },
      ],
      temperature: 0.75,
      maxTokens: 2048,
    });

    return this.parseGeneratedPost(response.content);
  }

  private async generateRewrite(
    trend: { headline: string; summary: string | null; sourceName: string },
    previousTitle: string,
    previousBody: string,
    feedback?: string,
  ): Promise<GeneratedPost> {
    const response = await this.routerAI.chatCompletion({
      model: this.model,
      messages: [
        { role: 'system', content: buildPersonalitySystemPrompt() },
        {
          role: 'user',
          content: rewritePostPrompt({
            headline: trend.headline,
            summary: trend.summary,
            sourceName: trend.sourceName,
            previousTitle,
            previousBody,
            feedback,
          }),
        },
      ],
      temperature: 0.85,
      maxTokens: 2048,
    });

    return this.parseGeneratedPost(response.content);
  }

  private parseGeneratedPost(content: string): GeneratedPost {
    const parsed = parseJsonObject<GeneratedPost>(content);
    if (!parsed?.title || !parsed?.body) {
      throw new Error('Content Agent failed to generate valid post JSON');
    }
    return parsed;
  }
}

function parseJsonObject<T>(content: string): T | null {
  const trimmed = content.trim();
  const jsonText = trimmed.startsWith('{')
    ? trimmed
    : trimmed.match(/\{[\s\S]*\}/)?.[0];

  if (!jsonText) return null;

  try {
    return JSON.parse(jsonText) as T;
  } catch {
    return null;
  }
}
