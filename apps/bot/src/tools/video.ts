import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { RouterAIVideoClient } from '@prepromo/ai-core';
import { getTelegramRuntime } from '../runtime.js';
import { publishToVk } from './vk-publish.js';

function videoClient(): RouterAIVideoClient {
  const apiKey = process.env.ROUTERAI_API_KEY?.trim();
  if (!apiKey) throw new Error('ROUTERAI_API_KEY не задан');
  return new RouterAIVideoClient({
    apiKey,
    baseUrl: process.env.ROUTERAI_BASE_URL?.trim() || undefined,
    model: process.env.ROUTERAI_VIDEO_MODEL?.trim() || 'x-ai/grok-imagine-video',
  });
}

export async function generateVideoFile(options: {
  prompt: string;
  aspectRatio?: '16:9' | '9:16' | '1:1';
}): Promise<{ filePath: string; jobId: string }> {
  const prompt = options.prompt.trim();
  if (prompt.length < 10) throw new Error('Слишком короткий prompt для видео');

  const dir = resolve(process.cwd(), 'data', 'videos');
  await mkdir(dir, { recursive: true });
  const filePath = join(dir, `${Date.now()}-${randomUUID().slice(0, 8)}.mp4`);

  const client = videoClient();
  const result = await client.generateAndDownload(
    {
      prompt,
      aspectRatio: options.aspectRatio ?? '9:16',
      duration: 4,
      resolution: '480p',
    },
    filePath,
  );
  return { filePath: result.filePath, jobId: result.jobId };
}

export async function generateAndSendVideo(options: {
  prompt: string;
  caption?: string;
  aspectRatio?: '16:9' | '9:16' | '1:1';
  /** After Telegram delivery, also wall.post to VK with caption as message. */
  publishToVk?: boolean;
}): Promise<{ filePath: string; jobId: string; vkPostId?: number; vkUrl?: string }> {
  const telegram = getTelegramRuntime();
  await telegram.sendMessage({
    text: options.publishToVk
      ? '🎬 Генерация видео + публикация во ВКонтакте (обычно 1–5 мин)…'
      : '🎬 Генерация видео запущена (обычно 1–5 мин)…',
    parseMode: undefined,
  });
  const made = await generateVideoFile(options);
  const caption = (options.caption ?? '').trim() || 'Видео готово';
  await telegram.sendVideo({ filePath: made.filePath, caption });

  if (!options.publishToVk) return made;

  try {
    const vk = await publishToVk({ message: caption, videoPath: made.filePath });
    await telegram.sendMessage({
      text: `✅ Опубликовано во ВКонтакте: ${vk.url}`,
      parseMode: undefined,
    });
    return { ...made, vkPostId: vk.postId, vkUrl: vk.url };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    await telegram.sendMessage({
      text: `⚠️ Видео в Telegram готово, но публикация во VK не удалась: ${msg}`,
      parseMode: undefined,
    });
    throw error;
  }
}
