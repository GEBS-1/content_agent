import type { Queue } from 'bullmq';
import { JOB_NAMES, type PipelineJobData } from '@prepromo/queue';

/** 09:00 MSK = 06:00 UTC */
const DAILY_CRON_UTC = '0 6 * * *';

export async function setupDailyScheduler(queue: Queue<PipelineJobData>): Promise<void> {
  const enabled = process.env.PIPELINE_CRON_ENABLED !== 'false';
  if (!enabled) {
    console.log('[Scheduler] Daily pipeline cron disabled (PIPELINE_CRON_ENABLED=false)');
    return;
  }

  const pattern = process.env.PIPELINE_CRON_PATTERN ?? DAILY_CRON_UTC;

  await queue.upsertJobScheduler(
    'daily-pipeline-09msk',
    { pattern },
    {
      name: JOB_NAMES.RUN_PIPELINE,
      data: { triggeredBy: 'scheduler' },
    },
  );

  console.log(`[Scheduler] Daily pipeline scheduled: ${pattern} (UTC)`);
}
