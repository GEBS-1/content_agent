import { escapeHtml } from '@prepromo/telegram';
import { getTelegramRuntime } from './runtime.js';
import { claimDueJobs, completeJob } from './tools/schedule-store.js';
import { generateAndSendVideo } from './tools/video.js';

let ticking = false;
let timer: NodeJS.Timeout | null = null;

async function processDue(): Promise<void> {
  if (ticking) return;
  ticking = true;
  try {
    const due = await claimDueJobs();
    if (!due.length) return;
    const telegram = getTelegramRuntime();

    for (const job of due) {
      try {
        if (job.type === 'reminder') {
          await telegram.sendMessage({
            text: escapeHtml(job.message?.trim() || 'Напоминание'),
          });
          await completeJob(job.id, { status: 'done' });
          continue;
        }

        if (job.type === 'generate_video') {
          const prompt = job.prompt?.trim();
          if (!prompt) {
            await completeJob(job.id, { status: 'failed', error: 'empty prompt' });
            await telegram.sendMessage({
              text: `⚠️ Запланированное видео ${job.id.slice(0, 8)} без prompt — пропущено.`,
            });
            continue;
          }
          const made = await generateAndSendVideo({
            prompt,
            caption: job.caption,
            aspectRatio: job.aspectRatio,
            publishToVk: job.publishToVk === true,
          });
          await completeJob(job.id, { status: 'done', resultPath: made.filePath });
          continue;
        }

        await completeJob(job.id, { status: 'failed', error: `unknown type` });
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        console.error(`[scheduler] job ${job.id} failed:`, msg);
        await completeJob(job.id, { status: 'failed', error: msg });
        try {
          await getTelegramRuntime().sendMessage({
            text: escapeHtml(`⚠️ Не удалось выполнить задачу ${job.id.slice(0, 8)}: ${msg}`),
          });
        } catch {
          /* ignore notify failures */
        }
      }
    }
  } finally {
    ticking = false;
  }
}

/** Poll scheduled jobs every 30s. Safe to call once at bot startup. */
export function startJobScheduler(): void {
  if (timer) return;
  console.log('[scheduler] started (30s tick)');
  void processDue();
  timer = setInterval(() => {
    void processDue();
  }, 30_000);
  timer.unref?.();
}
