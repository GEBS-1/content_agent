export interface TelegramConfig {
  botToken: string;
  adminChatId: string;
}

interface InlineKeyboardButton {
  text: string;
  callback_data: string;
}

interface SendMessageOptions {
  text: string;
  replyMarkup?: {
    inline_keyboard: InlineKeyboardButton[][];
  };
}

export class TelegramClient {
  private readonly apiBase: string;

  constructor(private readonly config: TelegramConfig) {
    this.apiBase = `https://api.telegram.org/bot${config.botToken}`;
  }

  isConfigured(): boolean {
    return Boolean(this.config.botToken && this.config.adminChatId);
  }

  getAdminChatId(): string {
    return this.config.adminChatId;
  }

  async sendMessage(options: SendMessageOptions): Promise<number | null> {
    const response = await fetch(`${this.apiBase}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: this.config.adminChatId,
        text: options.text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_markup: options.replyMarkup,
      }),
    });

    const data = (await response.json()) as { ok: boolean; result?: { message_id: number }; description?: string };
    if (!data.ok) {
      throw new Error(`Telegram sendMessage failed: ${data.description ?? response.status}`);
    }
    return data.result?.message_id ?? null;
  }

  async answerCallback(callbackQueryId: string, text: string): Promise<void> {
    await fetch(`${this.apiBase}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        callback_query_id: callbackQueryId,
        text,
        show_alert: false,
      }),
    });
  }

  async getUpdates(offset: number, timeout = 30): Promise<TelegramUpdate[]> {
    const response = await fetch(
      `${this.apiBase}/getUpdates?offset=${offset}&timeout=${timeout}&allowed_updates=${encodeURIComponent(JSON.stringify(['callback_query', 'message']))}`,
    );
    const data = (await response.json()) as { ok: boolean; result?: TelegramUpdate[]; description?: string };
    if (!data.ok) {
      throw new Error(`Telegram getUpdates failed: ${data.description ?? response.status}`);
    }
    return data.result ?? [];
  }
}

export interface TelegramUpdate {
  update_id: number;
  callback_query?: {
    id: string;
    from: { id: number };
    data?: string;
    message?: { chat: { id: number }; message_id: number };
  };
  message?: {
    chat: { id: number };
    text?: string;
  };
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
