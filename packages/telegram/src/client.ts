export interface TelegramConfig {
  botToken: string;
  adminChatId: string;
}

export interface InlineKeyboardButton {
  text: string;
  callback_data: string;
}

export interface ReplyKeyboardButton {
  text: string;
}

export type ReplyMarkup =
  | { inline_keyboard: InlineKeyboardButton[][] }
  | {
      keyboard: ReplyKeyboardButton[][];
      resize_keyboard?: boolean;
      is_persistent?: boolean;
    }
  | { remove_keyboard: true };

interface SendMessageOptions {
  text: string;
  replyMarkup?: ReplyMarkup;
  parseMode?: 'HTML' | 'Markdown' | undefined;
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
    const body: Record<string, unknown> = {
      chat_id: this.config.adminChatId,
      text: options.text,
      disable_web_page_preview: true,
      reply_markup: options.replyMarkup,
    };
    if (options.parseMode !== undefined) {
      body.parse_mode = options.parseMode;
    } else {
      body.parse_mode = 'HTML';
    }

    const response = await fetch(`${this.apiBase}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const data = (await response.json()) as {
      ok: boolean;
      result?: { message_id: number };
      description?: string;
    };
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
    const data = (await response.json()) as {
      ok: boolean;
      result?: TelegramUpdate[];
      description?: string;
    };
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

/** Persistent bottom keyboard — tap to switch modes. */
export function modeReplyKeyboard(): ReplyMarkup {
  return {
    keyboard: [
      [{ text: 'Личный помощник' }, { text: 'Контент-завод' }],
      [{ text: 'Статус режима' }],
    ],
    resize_keyboard: true,
    is_persistent: true,
  };
}

export function modeInlineKeyboard(): ReplyMarkup {
  return {
    inline_keyboard: [
      [
        { text: 'Личный помощник', callback_data: 'mode:personal' },
        { text: 'Контент-завод', callback_data: 'mode:factory' },
      ],
    ],
  };
}
