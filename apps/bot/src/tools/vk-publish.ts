import { readdir, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { VKClient } from '@prepromo/integrations';

function videosDir(): string {
  return resolve(process.cwd(), 'data', 'videos');
}

export function createVkClientFromEnv(): VKClient | null {
  const accessToken = process.env.VK_ACCESS_TOKEN?.trim() ?? '';
  const groupId = process.env.VK_GROUP_ID?.trim() ?? '';
  if (!accessToken || !groupId) return null;
  return new VKClient({ accessToken, groupId });
}

export function vkConfigured(): boolean {
  return Boolean(process.env.VK_ACCESS_TOKEN?.trim() && process.env.VK_GROUP_ID?.trim());
}

export function vkWallUrl(postId: number): string {
  const groupId = Math.abs(parseInt((process.env.VK_GROUP_ID ?? '').replace(/^-/, ''), 10));
  return `https://vk.com/wall-${groupId}_${postId}`;
}

/** Newest .mp4 in data/videos, or null. */
export async function findLatestVideo(): Promise<string | null> {
  const dir = videosDir();
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return null;
  }
  const mp4 = names.filter((n) => n.toLowerCase().endsWith('.mp4'));
  if (!mp4.length) return null;

  let best: { path: string; mtime: number } | null = null;
  for (const name of mp4) {
    const path = join(dir, name);
    try {
      const s = await stat(path);
      if (!best || s.mtimeMs > best.mtime) best = { path, mtime: s.mtimeMs };
    } catch {
      /* skip */
    }
  }
  return best?.path ?? null;
}

export interface PublishVkResult {
  postId: number;
  url: string;
  videoPath?: string;
}

export async function publishToVk(options: {
  message: string;
  videoPath?: string | null;
  useLatestVideo?: boolean;
}): Promise<PublishVkResult> {
  const client = createVkClientFromEnv();
  if (!client?.isConfigured()) {
    throw new Error(
      'VK не настроен: задайте VK_ACCESS_TOKEN и VK_GROUP_ID в .env на сервере бота, затем перезапустите prepromo-bot.',
    );
  }

  const message = options.message.trim();
  if (!message) throw new Error('Пустой текст поста (message)');

  let videoPath = options.videoPath?.trim() || undefined;
  if (!videoPath && options.useLatestVideo) {
    videoPath = (await findLatestVideo()) ?? undefined;
    if (!videoPath) {
      throw new Error('Нет локального видео в data/videos — сначала сгенерируй через generate_video.');
    }
  }

  const result = await client.publishPost(message, videoPath);
  return {
    postId: result.postId,
    url: vkWallUrl(result.postId),
    videoPath,
  };
}
