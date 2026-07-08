import { prisma } from '@prepromo/database';
import type { RouterAIClient } from '@prepromo/ai-core';
import { trendAnalysisPrompt } from '@prepromo/prompts';
import { DEFAULT_PERSONALITY } from '@prepromo/agent-personality';
import Parser from 'rss-parser';

export interface TrendFeedSource {
  name: string;
  url: string;
}

export const DEFAULT_TREND_SOURCES: TrendFeedSource[] = [
  { name: 'OpenAI Blog', url: 'https://openai.com/blog/rss.xml' },
  { name: 'Google AI Blog', url: 'https://blog.google/technology/ai/rss/' },
  { name: 'Hugging Face Blog', url: 'https://huggingface.co/blog/feed.xml' },
];

export interface TrendAgentResult {
  discovered: number;
  scored: number;
  saved: number;
}

interface ScoredHeadline {
  headline: string;
  score: number;
  reason: string;
}

const parser = new Parser({ timeout: 15_000 });

export class TrendAgent {
  constructor(
    private readonly routerAI: RouterAIClient,
    private readonly sources: TrendFeedSource[] = DEFAULT_TREND_SOURCES,
    private readonly model: string = DEFAULT_PERSONALITY.defaultModel,
    private readonly minScore: number = 6,
  ) {}

  async run(): Promise<TrendAgentResult> {
    const headlines = await this.fetchHeadlines();
    if (headlines.length === 0) {
      return { discovered: 0, scored: 0, saved: 0 };
    }

    const scored = await this.scoreHeadlines(headlines.map((h) => h.title));
    let saved = 0;

    for (const item of headlines) {
      const match = scored.find(
        (s) => s.headline.toLowerCase().trim() === item.title.toLowerCase().trim(),
      );
      const score = match?.score ?? 0;
      const scoreReason = match?.reason ?? null;

      if (score < this.minScore) continue;

      await prisma.trend.upsert({
        where: {
          headline_sourceName: {
            headline: item.title,
            sourceName: item.sourceName,
          },
        },
        create: {
          headline: item.title,
          summary: item.summary ?? null,
          sourceUrl: item.link ?? null,
          sourceName: item.sourceName,
          score,
          scoreReason,
          status: 'SCORED',
        },
        update: {
          summary: item.summary ?? null,
          sourceUrl: item.link ?? null,
          score,
          scoreReason,
          status: 'SCORED',
        },
      });
      saved++;
    }

    return {
      discovered: headlines.length,
      scored: scored.length,
      saved,
    };
  }

  private async fetchHeadlines(): Promise<
    Array<{ title: string; link?: string; summary?: string; sourceName: string }>
  > {
    const results: Array<{ title: string; link?: string; summary?: string; sourceName: string }> = [];

    for (const source of this.sources) {
      try {
        const feed = await parser.parseURL(source.url);
        for (const item of feed.items.slice(0, 5)) {
          if (!item.title) continue;
          results.push({
            title: item.title,
            link: item.link,
            summary: item.contentSnippet ?? item.content,
            sourceName: source.name,
          });
        }
      } catch (error) {
        console.warn(`[TrendAgent] Failed to fetch ${source.name}:`, error);
      }
    }

    return results;
  }

  private async scoreHeadlines(headlines: string[]): Promise<ScoredHeadline[]> {
    const response = await this.routerAI.chatCompletion({
      model: this.model,
      messages: [
        {
          role: 'system',
          content: 'Ты аналитик AI-трендов. Отвечай только валидным JSON.',
        },
        { role: 'user', content: trendAnalysisPrompt(headlines) },
      ],
      temperature: 0.3,
      maxTokens: 2048,
    });

    return parseJsonArray<ScoredHeadline>(response.content);
  }
}

function parseJsonArray<T>(content: string): T[] {
  const trimmed = content.trim();
  const jsonText = trimmed.startsWith('[')
    ? trimmed
    : trimmed.match(/\[[\s\S]*\]/)?.[0] ?? '[]';

  try {
    const parsed = JSON.parse(jsonText) as T[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
