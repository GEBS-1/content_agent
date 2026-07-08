import { config } from 'dotenv';
import { resolve } from 'node:path';
import { prisma } from '@prepromo/database';
import {
  createContentPipelineQueue,
  createRedisConnection,
  enqueueGenerateMedia,
  enqueueNextTopic,
  enqueueRewriteDraft,
} from '@prepromo/queue';
import { DraftNotifier, TelegramClient } from '@prepromo/telegram';

config({ path: resolve(process.cwd(), '../../.env') });
config({ path: resolve(process.cwd(), '.env') });

const botToken = process.env.TELEGRAM_BOT_TOKEN ?? '';
const adminChatId = process.env.TELEGRAM_ADMIN_CHAT_ID ?? '';
const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';

if (!botToken || !adminChatId) {
  console.error('[Bot] TELEGRAM_BOT_TOKEN and TELEGRAM_ADMIN_CHAT_ID are required');
  process.exit(1);
}

const telegram = new TelegramClient({ botToken, adminChatId });
const notifier = new DraftNotifier(telegram);
const connection = createRedisConnection(redisUrl);
const queue = createContentPipelineQueue(connection);

let offset = 0;

console.log('[Bot] Telegram bot started (long polling)');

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

  await enqueueGenerateMedia(queue, 'telegram', draftId);
  await telegram.answerCallback(callbackQueryId, 'Одобрено! Генерирую видео…');
  await notifier.notifyMediaRendering(draftId);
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

  await enqueueRewriteDraft(queue, draftId, 'telegram');
  await telegram.answerCallback(callbackQueryId, 'Переписываю…');
  await notifier.notifyRewriteQueued(draftId);
}

async function handleNextTopic(draftId: string, callbackQueryId: string): Promise<void> {
  const draft = await prisma.contentDraft.findUnique({ where: { id: draftId } });
  if (!draft || draft.status !== 'PENDING_REVIEW') {
    await telegram.answerCallback(callbackQueryId, 'Нельзя сменить тему для этого черновика');
    return;
  }

  await enqueueNextTopic(queue, draftId, 'telegram');
  await telegram.answerCallback(callbackQueryId, 'Ищу другую тему…');
  await notifier.notifyNextTopicQueued();
}

async function poll(): Promise<void> {
  while (true) {
    try {
      const updates = await telegram.getUpdates(offset, 30);

      for (const update of updates) {
        offset = update.update_id + 1;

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
        const draftId = callback.data.slice(colonIdx + 1);
        if (!draftId) continue;

        switch (action) {
          case 'approve':
            await handleApprove(draftId, callback.id);
            break;
          case 'reject':
            await handleReject(draftId, callback.id);
            break;
          case 'rewrite':
            await handleRewrite(draftId, callback.id);
            break;
          case 'next_topic':
            await handleNextTopic(draftId, callback.id);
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
