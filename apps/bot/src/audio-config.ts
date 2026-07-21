/** Max upload via HTTP / URL (default 150 MiB — enough for ~60 MB user files). */
export function audioMaxBytes(): number {
  const raw = process.env.AUDIO_MAX_BYTES?.trim();
  const n = raw ? Number.parseInt(raw, 10) : 150 * 1024 * 1024;
  return Number.isFinite(n) && n > 0 ? n : 150 * 1024 * 1024;
}

/** Max bytes per single Whisper STT request before ffmpeg chunking. */
export function audioChunkMaxBytes(): number {
  const raw = process.env.AUDIO_CHUNK_MAX_BYTES?.trim();
  const n = raw ? Number.parseInt(raw, 10) : 24 * 1024 * 1024;
  return Number.isFinite(n) && n > 0 ? n : 24 * 1024 * 1024;
}

export function audioUploadPort(): number {
  const raw = process.env.AUDIO_UPLOAD_PORT?.trim();
  const n = raw ? Number.parseInt(raw, 10) : 8787;
  return Number.isFinite(n) && n > 0 ? n : 8787;
}

export function audioUploadToken(): string | null {
  return process.env.AUDIO_UPLOAD_TOKEN?.trim() || null;
}

export function audioUploadPublicUrl(): string {
  const explicit = process.env.AUDIO_UPLOAD_PUBLIC_URL?.trim();
  if (explicit) return explicit.replace(/\/$/, '');
  const host = process.env.SERVER_HOST?.trim() || '195.19.7.201';
  return `http://${host}:${audioUploadPort()}`;
}

export function largeFileHelpMessage(fileSizeMb?: string): string {
  const token = audioUploadToken();
  const maxMb = (audioMaxBytes() / (1024 * 1024)).toFixed(0);
  const url = audioUploadPublicUrl();
  const sizeLine = fileSizeMb ? `Твой файл ~${fileSizeMb} МБ. ` : '';

  let msg =
    `${sizeLine}Telegram Bot API не отдаёт боту файлы >20 МБ — из чата большие файлы не скачать.\n\n` +
    `Вариант 1 — загрузка на сервер (до ${maxMb} МБ):\n`;

  if (token) {
    msg +=
      `curl -F "file=@путь/к/файлу.mp3" \\\n` +
      `  -H "Authorization: Bearer ${token}" \\\n` +
      `  ${url}/transcribe\n\n` +
      `Результат (transcript.txt + report.txt) придёт в этот Telegram-чат.\n\n`;
  } else {
    msg += `(на сервере не задан AUDIO_UPLOAD_TOKEN)\n\n`;
  }

  msg +=
    `Вариант 2 — прямая ссылка:\n` +
    `транскрибируй https://ссылка-на-файл\n\n` +
    `STT: whisper-large-v3. Файлы >24 МБ режутся на части (ffmpeg).`;

  return msg;
}
