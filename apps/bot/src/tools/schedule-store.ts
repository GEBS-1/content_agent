import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

const ROOT = resolve(process.cwd(), 'data');
const JOBS_PATH = resolve(ROOT, 'scheduled-jobs.json');

export type ScheduledJobType = 'reminder' | 'generate_video';

export interface ScheduledJob {
  id: string;
  type: ScheduledJobType;
  runAt: string; // ISO
  status: 'pending' | 'running' | 'done' | 'failed' | 'cancelled';
  createdAt: string;
  prompt?: string;
  caption?: string;
  message?: string;
  aspectRatio?: '16:9' | '9:16' | '1:1';
  /** For generate_video: also publish to VK after generation. */
  publishToVk?: boolean;
  error?: string;
  resultPath?: string;
}

interface JobsFile {
  jobs: ScheduledJob[];
}

async function load(): Promise<JobsFile> {
  try {
    const raw = await readFile(JOBS_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as JobsFile;
    return { jobs: Array.isArray(parsed.jobs) ? parsed.jobs : [] };
  } catch {
    return { jobs: [] };
  }
}

async function save(data: JobsFile): Promise<void> {
  await mkdir(dirname(JOBS_PATH), { recursive: true });
  await writeFile(JOBS_PATH, `${JSON.stringify(data, null, 2)}\n`, 'utf-8');
}

export async function listJobs(includeDone = false): Promise<ScheduledJob[]> {
  const data = await load();
  return data.jobs.filter((j) => includeDone || j.status === 'pending' || j.status === 'running');
}

export async function addJob(
  input: Omit<ScheduledJob, 'id' | 'status' | 'createdAt'>,
): Promise<ScheduledJob> {
  const data = await load();
  const job: ScheduledJob = {
    ...input,
    id: randomUUID(),
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  data.jobs.push(job);
  await save(data);
  return job;
}

export async function cancelJob(id: string): Promise<ScheduledJob | null> {
  const data = await load();
  const job = data.jobs.find((j) => j.id === id);
  if (!job) return null;
  if (job.status === 'pending') job.status = 'cancelled';
  await save(data);
  return job;
}

export async function claimDueJobs(now = new Date()): Promise<ScheduledJob[]> {
  const data = await load();
  const due: ScheduledJob[] = [];
  for (const job of data.jobs) {
    if (job.status !== 'pending') continue;
    if (new Date(job.runAt).getTime() > now.getTime()) continue;
    job.status = 'running';
    due.push(job);
  }
  if (due.length) await save(data);
  return due;
}

export async function completeJob(
  id: string,
  patch: Partial<Pick<ScheduledJob, 'status' | 'error' | 'resultPath'>>,
): Promise<void> {
  const data = await load();
  const job = data.jobs.find((j) => j.id === id);
  if (!job) return;
  Object.assign(job, patch);
  await save(data);
}

/** Parse user-facing time. Defaults to Europe/Moscow (+03:00) when timezone omitted. */
export function parseRunAt(raw: string, now = new Date()): Date | null {
  const t = raw.trim();
  if (!t) return null;

  // Explicit ISO with timezone or Trailing Z / offset
  if (/^\d{4}-\d{2}-\d{2}T/.test(t) || /[Zz]|[+-]\d{2}:?\d{2}$/.test(t)) {
    const iso = Date.parse(t);
    if (!Number.isNaN(iso)) return new Date(iso);
  }

  // "2026-07-21 07:00" or "21.07.2026 7:00" as MSK
  const mskDash = t.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/);
  if (mskDash) {
    const y = Number(mskDash[1]);
    const mo = Number(mskDash[2]);
    const d = Number(mskDash[3]);
    const h = Number(mskDash[4]);
    const mi = Number(mskDash[5]);
    return new Date(Date.UTC(y, mo - 1, d, h - 3, mi));
  }

  const mskDot = t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})[ T](\d{1,2}):(\d{2})$/);
  if (mskDot) {
    const d = Number(mskDot[1]);
    const mo = Number(mskDot[2]);
    const y = Number(mskDot[3]);
    const h = Number(mskDot[4]);
    const mi = Number(mskDot[5]);
    return new Date(Date.UTC(y, mo - 1, d, h - 3, mi));
  }

  // "завтра в 7:00" / "tomorrow 7:00"
  const tomorrow = /завтра|tomorrow/i.test(t);
  const hm = t.match(/(\d{1,2})[:.](\d{2})/);
  if (hm) {
    const h = Number(hm[1]);
    const mi = Number(hm[2]);
    const base = new Date(now.getTime());
    // interpret "now" calendar day in MSK
    const mskNow = new Date(now.getTime() + 3 * 3600_000);
    const y = mskNow.getUTCFullYear();
    const mo = mskNow.getUTCMonth();
    const d = mskNow.getUTCDate() + (tomorrow ? 1 : 0);
    const utcMs = Date.UTC(y, mo, d, h - 3, mi);
    let when = new Date(utcMs);
    if (!tomorrow && when.getTime() <= base.getTime()) {
      when = new Date(utcMs + 24 * 3600_000);
    }
    return when;
  }

  const fallback = Date.parse(t);
  if (!Number.isNaN(fallback)) return new Date(fallback);
  return null;
}
