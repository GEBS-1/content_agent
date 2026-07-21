import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { RouterAIAudioClient } from '@prepromo/ai-core';
import { getTelegramRuntime } from './runtime.js';

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

function audioClient(): RouterAIAudioClient {
  const apiKey = process.env.ROUTERAI_API_KEY?.trim();
  if (!apiKey) throw new Error('ROUTERAI_API_KEY не задан');
  return new RouterAIAudioClient({
    apiKey,
    baseUrl: process.env.ROUTERAI_BASE_URL?.trim() || undefined,
    audioModel: process.env.ROUTERAI_AUDIO_MODEL?.trim() || 'openai/gpt-audio-mini',
    fallbackSttModel:
      process.env.ROUTERAI_TRANSCRIBE_FALLBACK?.trim() || 'openai/whisper-large-v3',
    summaryModel: process.env.ROUTERAI_SUMMARY_MODEL?.trim() || 'openai/gpt-4o-mini',
  });
}

export interface ProcessAudioInput {
  buffer: Buffer;
  format: string;
  sourceLabel: string;
  language?: string;
}

export interface ProcessAudioResult {
  dir: string;
  transcriptPath: string;
  reportPath: string;
  transcript: string;
  report: string;
}

/** Stage 1: transcript file. Stage 2: brief report file. Both sent to Telegram. */
export async function processAudioPipeline(input: ProcessAudioInput): Promise<ProcessAudioResult> {
  const telegram = getTelegramRuntime();
  const client = audioClient();
  const id = stamp();
  const dir = resolve(process.cwd(), 'data', 'transcripts', id);
  await mkdir(dir, { recursive: true });

  await telegram.sendMessage({
    text: `🎙 Этап 1/2: транскрибация (${input.sourceLabel})…\nМодель: ${process.env.ROUTERAI_AUDIO_MODEL ?? 'openai/gpt-audio-mini'}`,
    parseMode: undefined,
  });

  const transcript = await client.transcribe({
    audio: input.buffer,
    format: input.format,
    language: input.language ?? 'ru',
  });

  const transcriptPath = join(dir, 'transcript.txt');
  const transcriptBody = [
    `# Транскрипт`,
    `Источник: ${input.sourceLabel}`,
    `Дата: ${new Date().toISOString()}`,
    `Модель: ${process.env.ROUTERAI_AUDIO_MODEL ?? 'openai/gpt-audio-mini'}`,
    '',
    transcript,
    '',
  ].join('\n');
  await writeFile(transcriptPath, transcriptBody, 'utf-8');

  await telegram.sendDocument({
    filePath: transcriptPath,
    caption: `Транскрипт (${input.sourceLabel})`,
  });

  await telegram.sendMessage({
    text: '📝 Этап 2/2: краткий отчёт по транскрипту…',
    parseMode: undefined,
  });

  const report = await client.summarizeTranscript(transcript);
  const reportPath = join(dir, 'report.txt');
  const reportBody = [
    `# Краткий отчёт`,
    `Источник: ${input.sourceLabel}`,
    `Дата: ${new Date().toISOString()}`,
    `Модель: ${process.env.ROUTERAI_SUMMARY_MODEL ?? 'openai/gpt-4o-mini'}`,
    '',
    report,
    '',
    '---',
    'Полный транскрипт: см. transcript.txt',
    '',
  ].join('\n');
  await writeFile(reportPath, reportBody, 'utf-8');

  await telegram.sendDocument({
    filePath: reportPath,
    caption: `Отчёт (${input.sourceLabel})`,
  });

  return { dir, transcriptPath, reportPath, transcript, report };
}
