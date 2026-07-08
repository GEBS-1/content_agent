import { config } from 'dotenv';
import { resolve } from 'node:path';
import { Worker, type Job } from 'bullmq';
import { prisma } from '@prepromo/database';
import { RouterAIClient, RouterAIVideoClient } from '@prepromo/ai-core';
import { ContentAgent } from '@prepromo/agent-content';
import { MediaAgent } from '@prepromo/agent-media';
import { PublisherAgent } from '@prepromo/agent-publisher';
import { TrendAgent } from '@prepromo/agent-trend';
import {
  createContentPipelineQueue,
  createRedisConnection,
  enqueuePublishContent,
  JOB_NAMES,
  QUEUE_NAMES,
  type PipelineJobData,
} from '@prepromo/queue';
import { DraftNotifier, TelegramClient } from '@prepromo/telegram';
import { setupDailyScheduler } from './scheduler.js';

config({ path: resolve(process.cwd(), '../../.env') });
config({ path: resolve(process.cwd(), '.env') });

function required(key: string): string {
  const value = process.env[key];
  if (!value) throw new Error(`Missing required environment variable: ${key}`);
  return value;
}

const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
const connection = createRedisConnection(redisUrl);
const pipelineQueue = createContentPipelineQueue(connection);

const routerAI = new RouterAIClient({
  apiKey: required('ROUTERAI_API_KEY'),
  baseUrl: process.env.ROUTERAI_BASE_URL ?? 'https://routerai.ru/api/v1',
});

const videoClient = new RouterAIVideoClient({
  apiKey: required('ROUTERAI_API_KEY'),
  baseUrl: process.env.ROUTERAI_BASE_URL ?? 'https://routerai.ru/api/v1',
  model: process.env.ROUTERAI_VIDEO_MODEL ?? 'x-ai/grok-imagine-video',
});

const telegram = new TelegramClient({
  botToken: process.env.TELEGRAM_BOT_TOKEN ?? '',
  adminChatId: process.env.TELEGRAM_ADMIN_CHAT_ID ?? '',
});
const notifier = new DraftNotifier(telegram);

const trendAgent = new TrendAgent(routerAI);
const contentAgent = new ContentAgent(routerAI);
const mediaAgent = new MediaAgent(routerAI, videoClient, {
  videosToRender: Number(process.env.VIDEOS_PER_DRAFT ?? '1'),
});
const publisherAgent = new PublisherAgent({
  vkAccessToken: process.env.VK_ACCESS_TOKEN,
  vkGroupId: process.env.VK_GROUP_ID,
});

async function loadDraftForNotify(draftId: string) {
  const draft = await prisma.contentDraft.findUnique({
    where: { id: draftId },
    include: { trend: true },
  });
  if (!draft) return null;
  return {
    id: draft.id,
    title: draft.title,
    body: draft.body,
    status: draft.status,
    monetizationPreview: draft.monetizationPreview,
    trend: draft.trend
      ? {
          headline: draft.trend.headline,
          sourceName: draft.trend.sourceName,
          sourceUrl: draft.trend.sourceUrl,
          score: draft.trend.score,
          scoreReason: draft.trend.scoreReason,
        }
      : null,
  };
}

const worker = new Worker<PipelineJobData>(
  QUEUE_NAMES.CONTENT_PIPELINE,
  async (job: Job<PipelineJobData>) => {
    console.log(`[Worker] Processing job ${job.name} (${job.id})`);

    switch (job.name) {
      case JOB_NAMES.DISCOVER_TRENDS: {
        const result = await trendAgent.run();
        console.log('[Worker] Trend discovery:', result);
        return result;
      }
      case JOB_NAMES.GENERATE_CONTENT: {
        const result = await contentAgent.run();
        console.log('[Worker] Content generation:', result);
        return result;
      }
      case JOB_NAMES.GENERATE_MEDIA: {
        const data = job.data as { draftId?: string };
        if (data.draftId) {
          await notifier.notifyMediaRendering(data.draftId);
        }
        const result = await mediaAgent.run(data.draftId);
        console.log('[Worker] Media generation:', result);
        return result;
      }
      case JOB_NAMES.PUBLISH_CONTENT: {
        const data = job.data as { draftId?: string };
        const result = await publisherAgent.run(data.draftId);
        console.log('[Worker] Publish:', result);
        return result;
      }
      case JOB_NAMES.RUN_PIPELINE: {
        const trendResult = await trendAgent.run();
        const contentResult = await contentAgent.run();
        return { trendResult, contentResult };
      }
      case JOB_NAMES.REWRITE_DRAFT: {
        const data = job.data as { draftId: string; feedback?: string };
        const result = await contentAgent.rewriteDraft(data.draftId, data.feedback);
        console.log('[Worker] Rewrite draft:', result);
        return result;
      }
      case JOB_NAMES.NEXT_TOPIC: {
        const data = job.data as { draftId: string };
        const result = await contentAgent.nextTopicFromDraft(data.draftId);
        console.log('[Worker] Next topic:', result);
        return result;
      }
      default:
        throw new Error(`Unknown job: ${job.name}`);
    }
  },
  { connection },
);

worker.on('completed', async (job: Job<PipelineJobData>, result: unknown) => {
  console.log(`[Worker] Completed ${job.name} (${job.id})`);

  try {
    if (
      job.name === JOB_NAMES.RUN_PIPELINE ||
      job.name === JOB_NAMES.GENERATE_CONTENT ||
      job.name === JOB_NAMES.REWRITE_DRAFT ||
      job.name === JOB_NAMES.NEXT_TOPIC
    ) {
      const contentResult =
        job.name === JOB_NAMES.RUN_PIPELINE
          ? (result as { contentResult?: { draftId?: string | null } })?.contentResult
          : (result as { draftId?: string | null });

      const draftId = contentResult?.draftId;
      if (draftId) {
        const draft = await loadDraftForNotify(draftId);
        if (draft) {
          await notifier.notifyDraft(draft);
        }
      } else if (job.name === JOB_NAMES.NEXT_TOPIC) {
        await notifier.notifyError('Другая тема', (result as { reason?: string })?.reason ?? 'Нет доступных трендов');
      }
    }

    if (job.name === JOB_NAMES.GENERATE_MEDIA) {
      const data = job.data as { draftId?: string; triggeredBy?: string };
      const mediaResult = result as { draftId?: string | null };
      const draftId = data.draftId ?? mediaResult.draftId;
      if (draftId) {
        const publishJobId = await enqueuePublishContent(pipelineQueue, data.triggeredBy ?? 'worker', draftId);
        console.log(`[Worker] Chained publish-content job ${publishJobId} for draft ${draftId}`);
      }
    }

    if (job.name === JOB_NAMES.PUBLISH_CONTENT) {
      const publishResult = result as { draftId?: string | null; vkPostId?: number | null; skipped?: boolean };
      if (publishResult.draftId && publishResult.vkPostId && !publishResult.skipped) {
        await notifier.notifyPublished(publishResult.draftId, publishResult.vkPostId);
      }
    }
  } catch (error) {
    console.error('[Worker] Post-completion hook failed:', error);
  }
});

worker.on('failed', async (job: Job<PipelineJobData> | undefined, error: Error) => {
  console.error(`[Worker] Failed ${job?.name} (${job?.id}):`, error);
  try {
    await notifier.notifyError(job?.name ?? 'worker', error.message);
  } catch (notifyError) {
    console.error('[Worker] Failed to send Telegram error:', notifyError);
  }
});

setupDailyScheduler(pipelineQueue)
  .then(() => {
    console.log(`[Worker] Listening on queue "${QUEUE_NAMES.CONTENT_PIPELINE}"`);
  })
  .catch((error) => {
    console.error('[Worker] Scheduler setup failed:', error);
    console.log(`[Worker] Listening on queue "${QUEUE_NAMES.CONTENT_PIPELINE}" (without scheduler)`);
  });
