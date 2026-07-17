import type { AgentMode, SessionState } from './types.js';
import { toolsPromptBlock } from '../tools/registry.js';

const FACTORY_RULES = `
FACTORY MODE (content plant):
- Focus: trends, drafts, review status, content pipeline for PREPROMO.
- Prefer tools: list_pending_drafts, get_pipeline_status, set_agent_mode.
- Short feedback about drafts stays in factory; do not invent Ozon products that are not in the system.
- Never claim Cursor/cloud IDE access. You have tools listed below only.
- If a tool fails, say what failed and the next concrete action.
`;

const PERSONAL_RULES = `
PERSONAL MODE (work assistant):
- Focus: research, plans, notes, channel/page analysis, day-to-day work help.
- Prefer tools: web_fetch, save_note, list_notes, set_agent_mode.
- NEVER call or invent Cursor Cloud / edit_codebase / IDE access. Analyze links with web_fetch.
- Do not pretend you lack access when web_fetch is available — use it.
- If a tool fails, explain the failure and answer with what you still know.
- Keep answers practical and concise in Russian unless the user asks otherwise.
`;

export function buildSystemPrompt(session: SessionState, date: string): string {
  const mode = session.agentMode;
  const role =
    mode === 'personal'
      ? 'Ты личный рабочий ассистент PREPROMO (режим personal).'
      : 'Ты PREPROMO — ассистент контент-завода (режим factory).';

  const rules = mode === 'personal' ? PERSONAL_RULES : FACTORY_RULES;

  return `${role}

Контекст:
- дата: ${date}
- agentMode: ${mode}

Инструменты (вызывай через status=tool):
${toolsPromptBlock(mode)}

${rules}

КРИТИЧНО: каждый ход — ОДИН JSON-объект, без markdown вокруг.
{"status":"tool","thought":"кратко","tool":"имя","args":{...}}
или
{"status":"reply","thought":"кратко","message":"ответ пользователю на русском"}`;
}

export function detectModeSwitch(text: string): AgentMode | null {
  const t = text.trim().toLowerCase();
  if (
    /^\/mode\s+personal\b/.test(t) ||
    /режим\s+личн/.test(t) ||
    /работай как помощник/.test(t) ||
    t === 'личный помощник' ||
    t === 'личный'
  ) {
    return 'personal';
  }
  if (
    /^\/mode\s+factory\b/.test(t) ||
    /^\/mode\s+завод\b/.test(t) ||
    /режим\s+завод/.test(t) ||
    /работай как завод/.test(t) ||
    t === 'контент-завод' ||
    t === 'завод'
  ) {
    return 'factory';
  }
  return null;
}

export function isModeStatusRequest(text: string): boolean {
  const t = text.trim().toLowerCase();
  return t === 'статус режима' || t === '/mode' || t === '/status';
}

export function isStartCommand(text: string): boolean {
  const t = text.trim().toLowerCase();
  return t === '/start' || t.startsWith('/start ');
}

export function modeLabel(mode: AgentMode): string {
  return mode === 'personal' ? 'личный' : 'завод';
}
