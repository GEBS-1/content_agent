import { config } from 'dotenv';
import { resolve } from 'node:path';
import { prisma } from '@prepromo/database';
import {
  DraftNotifier,
  escapeHtml,
  modeInlineKeyboard,
  modeReplyKeyboard,
  TelegramClient,
} from '@prepromo/telegram';
import { isModeStatusRequest, isStartCommand, modeLabel } from './agent/prompts.js';
import { runAgentTurn } from './agent/loop.js';
import { loadSession, saveSession } from './agent/session.js';
import type { AgentMode } from './agent/types.js';
import { setTelegramRuntime } from './runtime.js';
import { startJobScheduler } from './scheduler.js';
import { processAudioPipeline } from './audio-pipeline.js';
import { guessAudioFormat, isAudioDocument } from './audio-utils.js';
import {
  downloadAudioFromUrl,
  extractAudioUrl,
  extractWindowsAudioPath,
  isLocalPathTranscribeRequest,
  isTranscriptionHelpText,
  shouldFetchAudioFromText,
  transcriptionHelpMessage,
  windowsUploadCommand,
} from './audio-url.js';
import { largeFileHelpMessage, audioMaxBytes } from './audio-config.js';
import { isAudioBusy, tryAcquireAudioLock, releaseAudioLock } from './audio-guard.js';
import { startAudioUploadServer } from './upload-server.js';
import type { TelegramFileRef } from '@prepromo/telegram';

config({ path: resolve(process.cwd(), '../../.env') });
config({ path: resolve(process.cwd(), '.env') });

const botToken = process.env.TELEGRAM_BOT_TOKEN ?? '';
const adminChatId = process.env.TELEGRAM_ADMIN_CHAT_ID ?? '';
const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
const standalone = process.env.BOT_STANDALONE === '1' || process.env.BOT_STANDALONE === 'true';

if (!botToken || !adminChatId) {
  console.error('[Bot] TELEGRAM_BOT_TOKEN and TELEGRAM_ADMIN_CHAT_ID are required');
  process.exit(1);
}

const telegram = new TelegramClient({ botToken, adminChatId });
setTelegramRuntime(telegram);
const notifier = new DraftNotifier(telegram);
startJobScheduler();
startAudioUploadServer();

type QueueBundle = {
  queue: import('bullmq').Queue;
};

let queueBundle: QueueBundle | null = null;

async function getQueue(): Promise<QueueBundle> {
  if (queueBundle) return queueBundle;
  if (standalone) {
    throw new Error('BOT_STANDALONE=1: очередь черновиков отключена. Выключи standalone для approve/rewrite.');
  }
  const { createContentPipelineQueue, createRedisConnection } = await import('@prepromo/queue');
  const connection = createRedisConnection(redisUrl);
  const queue = createContentPipelineQueue(connection);
  queueBundle = { queue };
  return queueBundle;
}

function humanizeAudioError(msg: string): string {
  if (msg.startsWith('TELEGRAM_FILE_TOO_BIG:')) {
    const parts = msg.split(':');
    const mb = parts[1] && parts[1] !== '?' ? parts[1] : undefined;
    return largeFileHelpMessage(mb);
  }
  if (/file is too big/i.test(msg)) {
    return largeFileHelpMessage();
  }
  return msg;
}

async function handleAudioMessage(
  chatId: string,
  file: TelegramFileRef,
  sourceLabel: string,
  filePathHint?: string,
): Promise<void> {
  if (chatId !== adminChatId) return;
  if (!tryAcquireAudioLock()) {
    await sendAgentReply('Уже обрабатываю другое аудио…');
    return;
  }
  try {
    if (typeof file.file_size === 'number' && file.file_size > 20 * 1024 * 1024) {
      const mb = (file.file_size / (1024 * 1024)).toFixed(1);
      await telegram.sendMessage({ text: largeFileHelpMessage(mb), parseMode: undefined });
      return;
    }

    const downloaded = await telegram.downloadFile(file.file_id, file.file_size);
    const format =
      guessAudioFormat(filePathHint ?? downloaded.filePath, file.mime_type) ?? 'ogg';
    await processAudioPipeline({
      buffer: downloaded.buffer,
      format,
      sourceLabel,
      language: 'ru',
    });
    await sendAgentReply('Готово: отправил transcript.txt и report.txt.');
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error('[Bot] Audio pipeline error:', msg);
    await sendAgentReply(`Ошибка транскрибации: ${humanizeAudioError(msg)}`);
  } finally {
    releaseAudioLock();
  }
}

async function handleAudioUrlMessage(chatId: string, text: string): Promise<boolean> {
  if (chatId !== adminChatId) return false;
  if (!shouldFetchAudioFromText(text)) return false;
  const url = extractAudioUrl(text);
  if (!url) return false;

  if (!tryAcquireAudioLock()) {
    await sendAgentReply('Уже обрабатываю другое аудио…');
    return true;
  }
  try {
    await sendAgentReply(`Скачиваю аудио по ссылке (до ${(audioMaxBytes() / (1024 * 1024)).toFixed(0)} МБ)…\n${url}`);
    const { buffer, format } = await downloadAudioFromUrl(url);
    await processAudioPipeline({
      buffer,
      format,
      sourceLabel: `ссылка ${url}`,
      language: 'ru',
    });
    await sendAgentReply('Готово: отправил transcript.txt и report.txt.');
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error('[Bot] Audio URL pipeline error:', msg);
    await sendAgentReply(`Ошибка транскрибации: ${humanizeAudioError(msg)}`);
  } finally {
    releaseAudioLock();
  }
  return true;
}

let offset = 0;
let agentBusy = false;

console.log(
  `[Bot] started (modes + long-term memory${standalone ? ', STANDALONE no-redis' : ', redis pipeline'})`,
);

function chunkText(text: string, max = 3500): string[] {
  if (text.length <= max) return [text];
  const out: string[] = [];
  let rest = text;
  while (rest.length > 0) {
    out.push(rest.slice(0, max));
    rest = rest.slice(max);
  }
  return out;
}

async function sendAgentReply(text: string, withModeKeyboard = false): Promise<void> {
  const parts = chunkText(text);
  for (let i = 0; i < parts.length; i++) {
    const isLast = i === parts.length - 1;
    await telegram.sendMessage({
      text: escapeHtml(parts[i]!),
      replyMarkup: withModeKeyboard && isLast ? modeReplyKeyboard() : undefined,
    });
  }
}

async function sendModeMenu(current: AgentMode): Promise<void> {
  const label = modeLabel(current);
  await telegram.sendMessage({
    text:
      `Текущий режим: <b>${escapeHtml(label)}</b>\n\n` +
      `Нажми кнопку внизу экрана или одну из этих:\n` +
      `• Личный помощник — исследования, заметки, память, разбор ссылок\n` +
      `• Контент-завод — черновики и пайплайн\n\n` +
      `Голосовое / аудио до ~20 МБ — пришли файл.\n` +
      `Больше 20 МБ — /upload или «транскрибируй https://…»\n` +
      `Память: «запомни …» / «всегда отвечай …»\n` +
      `Или напиши /mode personal · /mode factory`,
    replyMarkup: modeInlineKeyboard(),
  });
  await telegram.sendMessage({
    text: 'Клавиатура режимов закреплена внизу чата.',
    replyMarkup: modeReplyKeyboard(),
  });
}

async function applyMode(mode: AgentMode): Promise<string> {
  const session = await loadSession();
  session.agentMode = mode;
  await saveSession(session);
  return `Режим: ${modeLabel(mode)}`;
}

async function handleApprove(draftId: string, callbackQueryId: string): Promise<void> {
  const draft = await prisma.contentDraft.findUnique({ where: { id: draftId } });
  if (!draft) {
    await telegram.answerCallback(callbackQueryId, 'Черновик не найден');
    return;
  }
  if (draft.status !== 'PENDING_REVIEW') {
    await telegram.answerCallback(callbackQueryId, `Статус: ${draft.status}`);
    return;
  }
  await prisma.contentDraft.update({
    where: { id: draftId },
    data: { status: 'APPROVED', reviewNote: 'Approved via Telegram' },
  });
  try {
    const { queue } = await getQueue();
    const { enqueueGenerateMedia } = await import('@prepromo/queue');
    await enqueueGenerateMedia(queue, 'telegram', draftId);
    await telegram.answerCallback(callbackQueryId, 'Одобрено! Генерирую видео…');
    await notifier.notifyMediaRendering(draftId);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    await telegram.answerCallback(callbackQueryId, 'Одобрено, но очередь недоступна');
    await sendAgentReply(`Черновик одобрен, но media queue: ${msg}`);
  }
}

async function handleReject(draftId: string, callbackQueryId: string): Promise<void> {
  const draft = await prisma.contentDraft.findUnique({ where: { id: draftId } });
  if (!draft) {
    await telegram.answerCallback(callbackQueryId, 'Черновик не найден');
    return;
  }
  if (draft.status !== 'PENDING_REVIEW') {
    await telegram.answerCallback(callbackQueryId, `Статус: ${draft.status}`);
    return;
  }
  await prisma.contentDraft.update({
    where: { id: draftId },
    data: { status: 'REJECTED', reviewNote: 'Rejected via Telegram' },
  });
  await telegram.answerCallback(callbackQueryId, 'Отклонено');
}

async function handleRewrite(draftId: string, callbackQueryId: string): Promise<void> {
  const draft = await prisma.contentDraft.findUnique({ where: { id: draftId } });
  if (!draft || draft.status !== 'PENDING_REVIEW') {
    await telegram.answerCallback(callbackQueryId, 'Нельзя переписать этот черновик');
    return;
  }
  try {
    const { queue } = await getQueue();
    const { enqueueRewriteDraft } = await import('@prepromo/queue');
    await enqueueRewriteDraft(queue, draftId, 'telegram');
    await telegram.answerCallback(callbackQueryId, 'Переписываю…');
    await notifier.notifyRewriteQueued(draftId);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    await telegram.answerCallback(callbackQueryId, 'Очередь недоступна');
    await sendAgentReply(`rewrite failed: ${msg}`);
  }
}

async function handleNextTopic(draftId: string, callbackQueryId: string): Promise<void> {
  const draft = await prisma.contentDraft.findUnique({ where: { id: draftId } });
  if (!draft || draft.status !== 'PENDING_REVIEW') {
    await telegram.answerCallback(callbackQueryId, 'Нельзя сменить тему для этого черновика');
    return;
  }
  try {
    const { queue } = await getQueue();
    const { enqueueNextTopic } = await import('@prepromo/queue');
    await enqueueNextTopic(queue, draftId, 'telegram');
    await telegram.answerCallback(callbackQueryId, 'Ищу другую тему…');
    await notifier.notifyNextTopicQueued();
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    await telegram.answerCallback(callbackQueryId, 'Очередь недоступна');
    await sendAgentReply(`next_topic failed: ${msg}`);
  }
}

async function handleTextMessage(chatId: string, text: string): Promise<void> {
  if (chatId !== adminChatId) return;

  if (isStartCommand(text) || isModeStatusRequest(text)) {
    const session = await loadSession();
    await sendModeMenu(session.agentMode);
    return;
  }

  if (text.trim().toLowerCase() === '/upload' || text.trim().toLowerCase() === '/upload_help') {
    await telegram.sendMessage({ text: largeFileHelpMessage(), parseMode: undefined });
    return;
  }

  // Reply-keyboard mode buttons → apply immediately (do not ask the LLM what "завод" means)
  const trimmed = text.trim().toLowerCase();
  if (trimmed === 'личный помощник' || trimmed === 'личный') {
    const confirm = await applyMode('personal');
    await sendAgentReply(confirm, true);
    return;
  }
  if (trimmed === 'контент-завод' || trimmed === 'завод') {
    const confirm = await applyMode('factory');
    await sendAgentReply(confirm, true);
    return;
  }

  // Windows local path — bot cannot read C:\ from chat
  const winPath = extractWindowsAudioPath(text);
  if (winPath && isLocalPathTranscribeRequest(text)) {
    await telegram.sendMessage({ text: windowsUploadCommand(winPath), parseMode: undefined });
    return;
  }

  // Audio URL bypasses Telegram 20MB getFile limit
  if (await handleAudioUrlMessage(chatId, text)) {
    return;
  }

  // Don't let LLM lie about "can't process audio"
  if (isTranscriptionHelpText(text)) {
    await telegram.sendMessage({ text: transcriptionHelpMessage(), parseMode: undefined });
    return;
  }

  if (agentBusy) {
    await sendAgentReply('Ещё обрабатываю предыдущий запрос…');
    return;
  }
  agentBusy = true;
  try {
    const result = await runAgentTurn({
      userText: text,
      chatId,
      onModeChanged: async (mode: AgentMode) => {
        console.log(`[Bot] agentMode → ${mode}`);
      },
    });
    console.log(`[Bot] agent steps: ${result.steps.join(', ') || 'none'} mode=${result.session.agentMode}`);
    const isModeOnly = result.steps.includes('mode_switch');
    await sendAgentReply(result.reply, isModeOnly);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error('[Bot] Agent error:', msg);
    await sendAgentReply(`Ошибка агента: ${msg}`);
  } finally {
    agentBusy = false;
  }
}

async function poll(): Promise<void> {
  while (true) {
    try {
      const updates = await telegram.getUpdates(offset, 30);

      for (const update of updates) {
        offset = update.update_id + 1;

        const message = update.message;
        if (message) {
          const chatId = String(message.chat.id);

          if (message.voice) {
            await handleAudioMessage(chatId, message.voice, 'голосовое Telegram');
            continue;
          }
          if (message.audio) {
            await handleAudioMessage(
              chatId,
              message.audio,
              message.audio.file_name ?? 'аудиофайл',
              message.audio.file_name,
            );
            continue;
          }
          if (message.document && isAudioDocument(message.document.file_name, message.document.mime_type)) {
            await handleAudioMessage(
              chatId,
              message.document,
              message.document.file_name ?? 'документ-аудио',
              message.document.file_name,
            );
            continue;
          }
        }

        if (message?.text) {
          await handleTextMessage(String(message.chat.id), message.text);
          continue;
        }

        const callback = update.callback_query;
        if (!callback?.data) continue;

        const chatId = String(callback.message?.chat.id ?? '');
        if (chatId !== adminChatId) {
          await telegram.answerCallback(callback.id, 'Нет доступа');
          continue;
        }

        const colonIdx = callback.data.indexOf(':');
        if (colonIdx === -1) continue;

        const action = callback.data.slice(0, colonIdx);
        const value = callback.data.slice(colonIdx + 1);
        if (!value) continue;

        if (action === 'mode') {
          const mode: AgentMode = value === 'personal' ? 'personal' : 'factory';
          const confirm = await applyMode(mode);
          await telegram.answerCallback(callback.id, confirm);
          await sendAgentReply(confirm, true);
          continue;
        }

        switch (action) {
          case 'approve':
            await handleApprove(value, callback.id);
            break;
          case 'reject':
            await handleReject(value, callback.id);
            break;
          case 'rewrite':
            await handleRewrite(value, callback.id);
            break;
          case 'next_topic':
            await handleNextTopic(value, callback.id);
            break;
        }
      }
    } catch (error) {
      console.error('[Bot] Poll error:', error);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

poll().catch((error) => {
  console.error('[Bot] Fatal:', error);
  process.exit(1);
});
