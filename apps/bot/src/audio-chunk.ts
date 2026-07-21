import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { readdir } from 'node:fs/promises';
import type { RouterAIAudioClient } from '@prepromo/ai-core';
import { getTelegramRuntime } from './runtime.js';
import { audioChunkMaxBytes } from './audio-config.js';

const execFileAsync = promisify(execFile);

export interface AudioChunk {
  buffer: Buffer;
  format: string;
}

async function ffmpegAvailable(): Promise<boolean> {
  try {
    await execFileAsync('ffmpeg', ['-version']);
    return true;
  } catch {
    return false;
  }
}

/** Split large audio into mp3 segments (~10 min) for Whisper size limits. */
export async function splitAudioIfNeeded(
  buffer: Buffer,
  format: string,
  maxBytes = audioChunkMaxBytes(),
): Promise<AudioChunk[]> {
  if (buffer.length <= maxBytes) {
    return [{ buffer, format }];
  }

  if (!(await ffmpegAvailable())) {
    throw new Error(
      `Файл ${(buffer.length / (1024 * 1024)).toFixed(1)} МБ — нужен ffmpeg на сервере для нарезки (>${(maxBytes / (1024 * 1024)).toFixed(0)} МБ на запрос STT)`,
    );
  }

  const dir = await mkdtemp(join(tmpdir(), 'prepromo-audio-'));
  const inputPath = join(dir, `input.${format.replace(/^\./, '')}`);
  const outPattern = join(dir, 'chunk_%03d.mp3');

  try {
    await writeFile(inputPath, buffer);
    await execFileAsync(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-i',
        inputPath,
        '-acodec',
        'libmp3lame',
        '-b:a',
        '64k',
        '-ar',
        '16000',
        '-ac',
        '1',
        '-f',
        'segment',
        '-segment_time',
        '600',
        '-reset_timestamps',
        '1',
        outPattern,
      ],
      { maxBuffer: 10 * 1024 * 1024 },
    );

    const files = (await readdir(dir))
      .filter((f) => f.startsWith('chunk_') && f.endsWith('.mp3'))
      .sort();

    if (!files.length) {
      throw new Error('ffmpeg не создал сегменты — проверь формат файла');
    }

    const chunks: AudioChunk[] = [];
    for (const name of files) {
      const part = await readFile(join(dir, name));
      chunks.push({ buffer: part, format: 'mp3' });
    }
    return chunks;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function transcribeWithChunking(
  client: RouterAIAudioClient,
  buffer: Buffer,
  format: string,
  language = 'ru',
): Promise<string> {
  const chunks = await splitAudioIfNeeded(buffer, format);
  const telegram = getTelegramRuntime();

  if (chunks.length > 1) {
    await telegram.sendMessage({
      text: `Файл большой (${(buffer.length / (1024 * 1024)).toFixed(1)} МБ) → нарезка на ${chunks.length} частей для Whisper…`,
      parseMode: undefined,
    });
  }

  const parts: string[] = [];
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i]!;
    if (chunks.length > 1) {
      await telegram.sendMessage({
        text: `🎙 STT часть ${i + 1}/${chunks.length}…`,
        parseMode: undefined,
      });
    }
    const text = await client.transcribe({
      audio: chunk.buffer,
      format: chunk.format,
      language,
    });
    parts.push(text);
  }

  return parts.join('\n\n');
}
