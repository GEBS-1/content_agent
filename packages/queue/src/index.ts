import { Queue } from 'bullmq';
import { JOB_NAMES, QUEUE_NAMES } from './types.js';
import type { PipelineJobData } from './types.js';

export * from './types.js';
export type { Queue };

export function createRedisConnection(redisUrl: string) {
  return {
    url: redisUrl,
    maxRetriesPerRequest: null,
  };
}

export function createContentPipelineQueue(connection: ReturnType<typeof createRedisConnection>): Queue<PipelineJobData> {
  return new Queue<PipelineJobData>(QUEUE_NAMES.CONTENT_PIPELINE, { connection });
}

export async function enqueueDiscoverTrends(
  queue: Queue<PipelineJobData>,
  triggeredBy?: string,
): Promise<string> {
  const job = await queue.add(JOB_NAMES.DISCOVER_TRENDS, { triggeredBy });
  return job.id ?? '';
}

export async function enqueueGenerateContent(
  queue: Queue<PipelineJobData>,
  triggeredBy?: string,
): Promise<string> {
  const job = await queue.add(JOB_NAMES.GENERATE_CONTENT, { triggeredBy });
  return job.id ?? '';
}

export async function enqueueRunPipeline(
  queue: Queue<PipelineJobData>,
  triggeredBy?: string,
): Promise<string> {
  const job = await queue.add(JOB_NAMES.RUN_PIPELINE, { triggeredBy });
  return job.id ?? '';
}

export async function enqueueGenerateMedia(
  queue: Queue<PipelineJobData>,
  triggeredBy?: string,
  draftId?: string,
): Promise<string> {
  const job = await queue.add(JOB_NAMES.GENERATE_MEDIA, { triggeredBy, draftId });
  return job.id ?? '';
}

export async function enqueuePublishContent(
  queue: Queue<PipelineJobData>,
  triggeredBy?: string,
  draftId?: string,
): Promise<string> {
  const job = await queue.add(JOB_NAMES.PUBLISH_CONTENT, { triggeredBy, draftId });
  return job.id ?? '';
}

export async function enqueueRewriteDraft(
  queue: Queue<PipelineJobData>,
  draftId: string,
  triggeredBy?: string,
  feedback?: string,
): Promise<string> {
  const job = await queue.add(JOB_NAMES.REWRITE_DRAFT, { triggeredBy, draftId, feedback });
  return job.id ?? '';
}

export async function enqueueNextTopic(
  queue: Queue<PipelineJobData>,
  draftId: string,
  triggeredBy?: string,
): Promise<string> {
  const job = await queue.add(JOB_NAMES.NEXT_TOPIC, { triggeredBy, draftId });
  return job.id ?? '';
}
