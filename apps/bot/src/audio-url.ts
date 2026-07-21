export function isTranscriptionHelpText(text: string): boolean {
  const t = text.trim().toLowerCase();
  if (/^\/transcribe\b/.test(t)) return true;
  if (looksLikeTranscribeRequest(text) && !extractAudioUrl(text)) return true;
  if (/транскриб/.test(t)) return true;
  if (/расшифру.*(аудио|голос|запис)/.test(t)) return true;
  if (/(почему|не ).*(транскриб|аудио|голосов)/.test(t)) return true;
  if (/не (помогает|работает|идет|идёт)/.test(t) && /(транскриб|аудио)/.test(t)) return true;
  if (/нет возможности.*(аудио|файл)/.test(t)) return true;
  return false;
}

export function transcriptionHelpMessage(): string {
  return (
    'Транскрибация — отдельный пайплайн (не текстовый чат).\n\n' +
    '• Голосовое / аудио до ~20 МБ — просто пришли файл\n' +
    '• Больше 20 МБ — см. ниже\n\n' +
    largeFileHelpMessage()
  );
}

import { audioMaxBytes, audioUploadPublicUrl, audioUploadToken, largeFileHelpMessage } from './audio-config.js';

const URL_RE = /https?:\/\/[^\s<>"']+/i;
const AUDIO_HINT = /\.(ogg|oga|opus|mp3|wav|m4a|aac|flac|webm)(\?|$)/i;

export function extractAudioUrl(text: string): string | null {
  const m = text.match(URL_RE);
  if (!m?.[0]) return null;
  return m[0].replace(/[),.;]+$/, '');
}

export function looksLikeTranscribeRequest(text: string): boolean {
  const t = text.trim().toLowerCase();
  return (
    /^\/transcribe\b/.test(t) ||
    /^транскриб/.test(t) ||
    t.includes('расшифруй') ||
    t.includes('транскрибируй')
  );
}

export function shouldFetchAudioFromText(text: string): boolean {
  const url = extractAudioUrl(text);
  if (!url) return false;
  if (looksLikeTranscribeRequest(text)) return true;
  if (AUDIO_HINT.test(url)) return true;
  return false;
}

/** Windows path like C:\Users\...\file.m4a mentioned in chat — bot can't read local disk. */
export function extractWindowsAudioPath(text: string): string | null {
  const m = text.match(/[A-Za-z]:\\[^\n\r"']+\.(m4a|mp3|wav|ogg|aac|flac|webm|mp4)/i);
  return m?.[0] ?? null;
}

export function isLocalPathTranscribeRequest(text: string): boolean {
  const t = text.toLowerCase();
  return (
    extractWindowsAudioPath(text) !== null &&
    (t.includes('транскриб') || t.includes('расшифру') || t.includes('.docx'))
  );
}

export function windowsUploadCommand(winPath: string): string {
  const token = audioUploadToken();
  const url = audioUploadPublicUrl();
  if (!token) return 'На сервере не настроен AUDIO_UPLOAD_TOKEN.';
  return (
    `Загрузи файл с ПК (бот не видит диск C:):\n\n` +
    `curl.exe -F "file=@${winPath}" -H "Authorization: Bearer ${token}" ${url}/transcribe\n\n` +
    `В Telegram придут: transcription.docx + txt файлы.`
  );
}

export function formatFromUrl(url: string): string {
  const path = url.split('?')[0]!.toLowerCase();
  if (path.endsWith('.mp3')) return 'mp3';
  if (path.endsWith('.wav')) return 'wav';
  if (path.endsWith('.m4a')) return 'm4a';
  if (path.endsWith('.flac')) return 'flac';
  if (path.endsWith('.aac')) return 'aac';
  if (path.endsWith('.webm')) return 'webm';
  if (path.endsWith('.ogg') || path.endsWith('.oga') || path.endsWith('.opus')) return 'ogg';
  return 'mp3';
}

/** Download audio from a public URL (bypasses Telegram 20MB getFile limit). */
export async function downloadAudioFromUrl(
  url: string,
  maxBytes = audioMaxBytes(),
): Promise<{ buffer: Buffer; format: string }> {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'PREPROMO-Bot/1.0 (+audio-transcribe)' },
    redirect: 'follow',
  });
  if (!response.ok) {
    throw new Error(`Не удалось скачать аудио по ссылке: HTTP ${response.status}`);
  }
  const len = Number(response.headers.get('content-length') ?? 0);
  if (len > maxBytes) {
    throw new Error(`Файл по ссылке слишком большой (${(len / (1024 * 1024)).toFixed(1)} МБ, лимит ${maxBytes / (1024 * 1024)} МБ)`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > maxBytes) {
    throw new Error(`Файл по ссылке слишком большой (${(buffer.length / (1024 * 1024)).toFixed(1)} МБ)`);
  }
  const ctype = response.headers.get('content-type') ?? '';
  let format = formatFromUrl(url);
  if (ctype.includes('mpeg') || ctype.includes('mp3')) format = 'mp3';
  else if (ctype.includes('wav')) format = 'wav';
  else if (ctype.includes('ogg')) format = 'ogg';
  else if (ctype.includes('m4a') || ctype.includes('mp4')) format = 'm4a';
  return { buffer, format };
}
