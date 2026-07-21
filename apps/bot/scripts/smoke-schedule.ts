/**
 * Smoke for schedule time parsing (no network).
 */
import { parseRunAt } from '../src/tools/schedule-store.js';

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(msg);
}

function main(): void {
  const iso = parseRunAt('2026-07-22T07:00:00+03:00');
  assert(iso && iso.toISOString() === '2026-07-22T04:00:00.000Z', `iso got ${iso?.toISOString()}`);

  const msk = parseRunAt('2026-07-22 07:00');
  assert(msk && msk.toISOString() === '2026-07-22T04:00:00.000Z', `msk got ${msk?.toISOString()}`);

  const base = new Date('2026-07-21T10:00:00.000Z');
  const tomorrow = parseRunAt('завтра в 7:00', base);
  // base UTC 10:00 = MSK 13:00 on Jul 21 → tomorrow 7:00 MSK = Jul 22 04:00 UTC
  assert(
    tomorrow && tomorrow.toISOString() === '2026-07-22T04:00:00.000Z',
    `tomorrow got ${tomorrow?.toISOString()}`,
  );

  console.log('SCHEDULE_SMOKE_OK');
}

main();
