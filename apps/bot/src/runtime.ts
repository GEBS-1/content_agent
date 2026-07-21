import type { TelegramClient } from '@prepromo/telegram';

let telegram: TelegramClient | null = null;

export function setTelegramRuntime(client: TelegramClient): void {
  telegram = client;
}

export function getTelegramRuntime(): TelegramClient {
  if (!telegram) {
    throw new Error('Telegram runtime not initialized');
  }
  return telegram;
}
