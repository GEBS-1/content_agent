const AUDIO_MIME = /^audio\//;
const AUDIO_EXT = /\.(ogg|oga|opus|mp3|wav|m4a|aac|flac|webm)$/i;

export function guessAudioFormat(filePath: string, mimeType?: string): string | null {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.ogg') || lower.endsWith('.oga')) return 'ogg';
  if (lower.endsWith('.opus')) return 'ogg';
  if (lower.endsWith('.mp3')) return 'mp3';
  if (lower.endsWith('.wav')) return 'wav';
  if (lower.endsWith('.m4a')) return 'm4a';
  if (lower.endsWith('.aac')) return 'aac';
  if (lower.endsWith('.flac')) return 'flac';
  if (lower.endsWith('.webm')) return 'webm';
  if (mimeType?.includes('ogg')) return 'ogg';
  if (mimeType?.includes('mpeg') || mimeType?.includes('mp3')) return 'mp3';
  if (mimeType?.includes('wav')) return 'wav';
  if (mimeType?.includes('m4a') || mimeType?.includes('mp4')) return 'm4a';
  if (mimeType?.includes('webm')) return 'webm';
  return null;
}

export function isAudioDocument(fileName?: string, mimeType?: string): boolean {
  if (mimeType && AUDIO_MIME.test(mimeType)) return true;
  if (fileName && AUDIO_EXT.test(fileName)) return true;
  return false;
}
