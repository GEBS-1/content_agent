/**
 * Unit checks for LLM decision parsing + plain-text fallback (no network).
 */
import {
  fallbackReplyFromRaw,
  normalizeDecision,
  parseDecisionFromModelText,
} from '../src/agent/parse-decision.js';

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(msg);
}

function main(): void {
  const strict = parseDecisionFromModelText(
    '{"status":"reply","message":"Привет!"}',
  );
  assert(strict?.status === 'reply' && strict.message === 'Привет!', 'strict reply');

  const fenced = parseDecisionFromModelText(
    '```json\n{"status":"tool","tool":"remember","args":{"fact":"x"}}\n```',
  );
  assert(fenced?.status === 'tool' && fenced.tool === 'remember', 'fenced tool');

  const alias = normalizeDecision({
    type: 'answer',
    content: 'Обычный ответ',
  });
  assert(alias?.status === 'reply' && alias.message === 'Обычный ответ', 'alias reply');

  const plain = fallbackReplyFromRaw(
    'Работа без БД связана с режимом BOT_STANDALONE=1. Postgres можно поднять на VPS.',
  );
  assert(plain?.status === 'reply' && (plain.message?.includes('BOT_STANDALONE') ?? false), 'fallback');

  const broken = parseDecisionFromModelText('### Сценарий видео\n1. Покажи стол');
  assert(broken === null, 'markdown script is not JSON decision');
  const fb = fallbackReplyFromRaw('### Сценарий видео\n1. Покажи стол');
  assert(fb?.status === 'reply', 'markdown becomes reply via fallback');

  console.log('PARSE_SMOKE_OK');
}

main();
