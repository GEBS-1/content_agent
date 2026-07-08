import { TelegramClient, escapeHtml } from './client.js';

export interface DraftPreview {
  id: string;
  title: string;
  body: string;
  status: string;
  monetizationPreview?: string | null;
  trend?: {
    headline: string;
    sourceName: string;
    sourceUrl?: string | null;
    score: number;
    scoreReason?: string | null;
  } | null;
}

export class DraftNotifier {
  constructor(private readonly telegram: TelegramClient) {}

  async notifyDraft(draft: DraftPreview): Promise<void> {
    if (!this.telegram.isConfigured()) return;

    const preview = draft.body.length > 1000 ? `${draft.body.slice(0, 1000)}…` : draft.body;
    const lines = [
      '📋 <b>Черновик на ревью</b>',
      '',
    ];

    if (draft.trend) {
      lines.push(
        `📰 <b>Тренд:</b> ${escapeHtml(draft.trend.headline)}`,
        `📊 <b>Score:</b> ${draft.trend.score}/10 — ${escapeHtml(draft.trend.scoreReason ?? 'без пояснения')}`,
        `🔗 <b>Источник:</b> ${escapeHtml(draft.trend.sourceName)}`,
      );
      if (draft.trend.sourceUrl) {
        lines.push(`<a href="${escapeHtml(draft.trend.sourceUrl)}">Открыть материал</a>`);
      }
      lines.push('');
    }

    lines.push(
      `<b>${escapeHtml(draft.title)}</b>`,
      '',
      escapeHtml(preview),
    );

    if (draft.monetizationPreview) {
      lines.push('', `💰 <b>Монетизация:</b> ${escapeHtml(draft.monetizationPreview)}`);
    }

    await this.telegram.sendMessage({
      text: lines.join('\n'),
      replyMarkup: {
        inline_keyboard: [
          [
            { text: '✅ Одобрить', callback_data: `approve:${draft.id}` },
            { text: '❌ Отклонить', callback_data: `reject:${draft.id}` },
          ],
          [
            { text: '✏️ Переписать', callback_data: `rewrite:${draft.id}` },
            { text: '🔀 Другая тема', callback_data: `next_topic:${draft.id}` },
          ],
        ],
      },
    });
  }

  async notifyPublished(draftId: string, vkPostId: number): Promise<void> {
    if (!this.telegram.isConfigured()) return;
    await this.telegram.sendMessage({
      text: `✅ Опубликовано в VK\nПост ID: <b>${vkPostId}</b>`,
    });
  }

  async notifyPipelineStarted(jobName: string, jobId: string): Promise<void> {
    if (!this.telegram.isConfigured()) return;
    await this.telegram.sendMessage({
      text: `🔄 Запущен pipeline: <b>${escapeHtml(jobName)}</b> (job ${jobId})`,
    });
  }

  async notifyMediaRendering(draftId: string): Promise<void> {
    if (!this.telegram.isConfigured()) return;
    await this.telegram.sendMessage({
      text: `🎬 Генерирую видео… Это может занять несколько минут.`,
    });
  }

  async notifyRewriteQueued(draftId: string): Promise<void> {
    if (!this.telegram.isConfigured()) return;
    await this.telegram.sendMessage({
      text: `✏️ Переписываю черновик…`,
    });
  }

  async notifyNextTopicQueued(): Promise<void> {
    if (!this.telegram.isConfigured()) return;
    await this.telegram.sendMessage({
      text: `🔀 Ищу другую тему и пишу новый черновик…`,
    });
  }

  async notifyError(context: string, error: string): Promise<void> {
    if (!this.telegram.isConfigured()) return;
    await this.telegram.sendMessage({
      text: `⚠️ <b>${escapeHtml(context)}</b>\n\n<code>${escapeHtml(error.slice(0, 500))}</code>`,
    });
  }
}
