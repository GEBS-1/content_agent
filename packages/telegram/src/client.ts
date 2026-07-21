import { createReadStream } from 'node:fs';
import { basename } from 'node:path';
import fetch from 'node-fetch';
import FormData from 'form-data';
import { SocksProxyAgent } from 'socks-proxy-agent';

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

function getProxyUrl(): string | undefined {
  const raw = process.env.TELEGRAM_PROXY_URL?.trim() || process.env.HTTPS_PROXY?.trim();
  if (!raw) return undefined;
  return raw.replace(/^socks5:\/\/IP:/, 'socks5://');
}

let cachedAgent: SocksProxyAgent | undefined;

function getAgent(): SocksProxyAgent | undefined {
  const url = getProxyUrl();
  if (!url) return undefined;
  if (!cachedAgent) {
    cachedAgent = new SocksProxyAgent(url);
    const safe = url.replace(/:[^:@]+@/, ':***@');
    console.log(`[telegram] Proxy: ${safe}`);
  }
  return cachedAgent;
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

  private async apiFetch(url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) {
    const agent = getAgent();
    const response = await fetch(url, {
      method: init?.method,
      headers: init?.headers,
      body: init?.body,
      agent,
      timeout: 120_000,
    } as Parameters<typeof fetch>[1]);
    return response;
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

    const response = await this.apiFetch(`${this.apiBase}/sendMessage`, {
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
    await this.apiFetch(`${this.apiBase}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        callback_query_id: callbackQueryId,
        text,
        show_alert: false,
      }),
    });
  }

  /** Upload and send a local video file to the admin chat. */
  async sendVideo(options: {
    filePath: string;
    caption?: string;
    supportsStreaming?: boolean;
  }): Promise<number | null> {
    const form = new FormData();
    form.append('chat_id', this.config.adminChatId);
    form.append('video', createReadStream(options.filePath), {
      filename: basename(options.filePath) || 'video.mp4',
      contentType: 'video/mp4',
    });
    if (options.caption) {
      form.append('caption', options.caption.slice(0, 1024));
    }
    if (options.supportsStreaming !== false) {
      form.append('supports_streaming', 'true');
    }

    const agent = getAgent();
    const response = await fetch(`${this.apiBase}/sendVideo`, {
      method: 'POST',
      body: form,
      headers: form.getHeaders(),
      agent,
      timeout: 300_000,
    } as Parameters<typeof fetch>[1]);

    const data = (await response.json()) as {
      ok: boolean;
      result?: { message_id: number };
      description?: string;
    };
    if (!data.ok) {
      throw new Error(`Telegram sendVideo failed: ${data.description ?? response.status}`);
    }
    return data.result?.message_id ?? null;
  }

  /**
   * Download Telegram file bytes by file_id.
   * Bot API limit: files larger than ~20 MB cannot be downloaded (not a model issue).
   */
  async downloadFile(
    fileId: string,
    knownSizeBytes?: number,
  ): Promise<{ buffer: Buffer; filePath: string }> {
    if (typeof knownSizeBytes === 'number' && knownSizeBytes > TELEGRAM_BOT_FILE_MAX_BYTES) {
      const mb = (knownSizeBytes / (1024 * 1024)).toFixed(1);
      throw new Error(
        `TELEGRAM_FILE_TOO_BIG:${mb}:Файл ${mb} МБ. Лимит Telegram Bot API — 20 МБ (это не модель). Пришли файл меньше 20 МБ или ссылку на аудио.`,
      );
    }

    const metaResponse = await this.apiFetch(`${this.apiBase}/getFile?file_id=${encodeURIComponent(fileId)}`);
    const meta = (await metaResponse.json()) as {
      ok: boolean;
      result?: { file_path?: string; file_size?: number };
      description?: string;
    };
    if (!meta.ok || !meta.result?.file_path) {
      const desc = meta.description ?? String(metaResponse.status);
      if (/file is too big/i.test(desc)) {
        throw new Error(
          'TELEGRAM_FILE_TOO_BIG:?:Файл слишком большой для Telegram Bot API (лимит ~20 МБ). Это не модель gpt-audio-mini. Сожми/разрежь аудио или пришли публичную ссылку на файл.',
        );
      }
      throw new Error(`Telegram getFile failed: ${desc}`);
    }
    const filePath = meta.result.file_path;
    const fileUrl = `https://api.telegram.org/file/bot${this.config.botToken}/${filePath}`;
    const agent = getAgent();
    const fileResponse = await fetch(fileUrl, { agent, timeout: 300_000 } as Parameters<typeof fetch>[1]);
    if (!fileResponse.ok) {
      throw new Error(`Telegram file download failed: ${fileResponse.status}`);
    }
    const buffer = Buffer.from(await fileResponse.arrayBuffer());
    return { buffer, filePath };
  }

  /** Upload a local document to the admin chat. */
  async sendDocument(options: { filePath: string; caption?: string }): Promise<number | null> {
    const form = new FormData();
    form.append('chat_id', this.config.adminChatId);
    form.append('document', createReadStream(options.filePath), {
      filename: basename(options.filePath),
    });
    if (options.caption) {
      form.append('caption', options.caption.slice(0, 1024));
    }

    const agent = getAgent();
    const response = await fetch(`${this.apiBase}/sendDocument`, {
      method: 'POST',
      body: form,
      headers: form.getHeaders(),
      agent,
      timeout: 300_000,
    } as Parameters<typeof fetch>[1]);

    const data = (await response.json()) as {
      ok: boolean;
      result?: { message_id: number };
      description?: string;
    };
    if (!data.ok) {
      throw new Error(`Telegram sendDocument failed: ${data.description ?? response.status}`);
    }
    return data.result?.message_id ?? null;
  }

  async getUpdates(offset: number, timeout = 30): Promise<TelegramUpdate[]> {
    const response = await this.apiFetch(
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

/** Bot API getFile rejects files larger than this (~20 MiB). */
export const TELEGRAM_BOT_FILE_MAX_BYTES = 20 * 1024 * 1024;

export interface TelegramFileRef {
  file_id: string;
  file_unique_id?: string;
  file_name?: string;
  mime_type?: string;
  duration?: number;
  /** Size in bytes when Telegram provides it (voice/audio/document). */
  file_size?: number;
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
    voice?: TelegramFileRef;
    audio?: TelegramFileRef;
    video_note?: TelegramFileRef;
    document?: TelegramFileRef;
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
