import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import Busboy from 'busboy';
import { processAudioPipeline } from './audio-pipeline.js';
import { guessAudioFormat } from './audio-utils.js';
import {
  audioMaxBytes,
  audioUploadPort,
  audioUploadToken,
} from './audio-config.js';
import { isAudioBusy, tryAcquireAudioLock, releaseAudioLock } from './audio-guard.js';

function unauthorized(res: ServerResponse): void {
  res.writeHead(401, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: false, error: 'unauthorized' }));
}

function badRequest(res: ServerResponse, msg: string): void {
  res.writeHead(400, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: false, error: msg }));
}

function readAuth(req: IncomingMessage): string | null {
  const h = req.headers.authorization?.trim();
  if (!h?.toLowerCase().startsWith('bearer ')) return null;
  return h.slice(7).trim();
}

async function handleTranscribeUpload(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const token = audioUploadToken();
  if (!token) {
    badRequest(res, 'AUDIO_UPLOAD_TOKEN not configured');
    return;
  }
  if (readAuth(req) !== token) {
    unauthorized(res);
    return;
  }
  if (isAudioBusy()) {
    res.writeHead(429, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'another audio job is running' }));
    return;
  }
  if (!tryAcquireAudioLock()) {
    res.writeHead(429, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'busy' }));
    return;
  }

  const maxBytes = audioMaxBytes();
  const jobId = randomUUID().slice(0, 8);

  try {
    const parsed = await new Promise<{ buffer: Buffer; filename: string }>((resolve, reject) => {
      const bb = Busboy({ headers: req.headers, limits: { fileSize: maxBytes, files: 1 } });
      let fileBuffer: Buffer | null = null;
      let filename = 'upload.bin';
      let tooBig = false;

      bb.on('file', (_name, stream, info) => {
        filename = info.filename || filename;
        const chunks: Buffer[] = [];
        let size = 0;
        stream.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            tooBig = true;
            stream.resume();
            return;
          }
          chunks.push(chunk);
        });
        stream.on('end', () => {
          if (!tooBig) fileBuffer = Buffer.concat(chunks);
        });
      });

      bb.on('error', reject);
      bb.on('finish', () => {
        if (tooBig) {
          reject(new Error(`file exceeds ${maxBytes} bytes`));
          return;
        }
        if (!fileBuffer?.length) {
          reject(new Error('no file in multipart field "file"'));
          return;
        }
        resolve({ buffer: fileBuffer, filename });
      });

      req.pipe(bb);
    });

    const format = guessAudioFormat(parsed.filename) ?? 'mp3';
    const mb = (parsed.buffer.length / (1024 * 1024)).toFixed(1);

    res.writeHead(202, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: true,
        jobId,
        message: `Accepted ${mb} MB — processing in background, results to Telegram`,
      }),
    );

    void processAudioPipeline({
      buffer: parsed.buffer,
      format,
      sourceLabel: `upload ${parsed.filename} (${mb} MB)`,
      language: 'ru',
    })
      .then(() => console.log(`[upload] job ${jobId} done`))
      .catch((error) => {
        console.error(`[upload] job ${jobId} failed:`, error);
      })
      .finally(() => releaseAudioLock());
  } catch (error) {
    releaseAudioLock();
    const msg = error instanceof Error ? error.message : String(error);
    badRequest(res, msg);
  }
}

export function startAudioUploadServer(): void {
  const token = audioUploadToken();
  if (!token) {
    console.log('[upload] disabled (set AUDIO_UPLOAD_TOKEN to enable large-file HTTP upload)');
    return;
  }

  const port = audioUploadPort();
  const server = createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (req.method === 'POST' && req.url === '/transcribe') {
      void handleTranscribeUpload(req, res);
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });

  server.listen(port, '0.0.0.0', () => {
    console.log(`[upload] audio upload server on :${port} (max ${(audioMaxBytes() / (1024 * 1024)).toFixed(0)} MB)`);
  });
}
