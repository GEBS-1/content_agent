import { RouterAIClient } from '@prepromo/ai-core';
import type { ChatMessage } from '@prepromo/shared';
import { buildSystemPrompt, detectModeSwitch, modeLabel } from './prompts.js';
import { compactHistory, archiveMessages } from './memory.js';
import { loadSession, saveSession } from './session.js';
import type { AgentMode, AgentStep, SessionState } from './types.js';
import { getTool } from '../tools/registry.js';

const MAX_STEPS = 8;
const MAX_HISTORY = 40;
const KEEP_RECENT = 24;
const PARSE_RETRIES = 2;

function todayDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function parseJsonLoose(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error('not json');
  }
}

function normalizeDecision(raw: unknown): AgentStep | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const status = obj.status === 'tool' || obj.status === 'reply' ? obj.status : null;
  if (!status) return null;
  if (status === 'reply') {
    return {
      status: 'reply',
      thought: typeof obj.thought === 'string' ? obj.thought : undefined,
      message: typeof obj.message === 'string' ? obj.message : String(obj.message ?? ''),
    };
  }
  return {
    status: 'tool',
    thought: typeof obj.thought === 'string' ? obj.thought : undefined,
    tool: typeof obj.tool === 'string' ? obj.tool : undefined,
    args: obj.args && typeof obj.args === 'object' ? (obj.args as Record<string, unknown>) : {},
  };
}

async function persistMessages(messages: ChatMessage[]): Promise<ChatMessage[]> {
  if (messages.length <= MAX_HISTORY) return messages;
  return compactHistory(messages, KEEP_RECENT);
}

function getClient(): RouterAIClient {
  const apiKey = process.env.ROUTERAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('ROUTERAI_API_KEY не задан');
  }
  return new RouterAIClient({
    apiKey,
    baseUrl: process.env.ROUTERAI_BASE_URL?.trim() || undefined,
  });
}

export interface RunAgentOptions {
  userText: string;
  chatId: string;
  onModeChanged?: (mode: AgentMode) => void | Promise<void>;
}

export interface RunAgentResult {
  reply: string;
  session: SessionState;
  steps: string[];
}

export async function runAgentTurn(options: RunAgentOptions): Promise<RunAgentResult> {
  const session = await loadSession();
  const steps: string[] = [];
  const date = todayDate();

  const switched = detectModeSwitch(options.userText);
  if (switched && switched !== session.agentMode) {
    session.agentMode = switched;
    await saveSession(session);
    if (options.onModeChanged) await options.onModeChanged(switched);
    const confirm = `Режим: ${modeLabel(switched)}`;
    session.agentMessages = await persistMessages([
      ...session.agentMessages,
      { role: 'user', content: options.userText },
      { role: 'assistant', content: confirm },
    ]);
    await archiveMessages([
      { role: 'user', content: options.userText },
      { role: 'assistant', content: confirm },
    ]);
    await saveSession(session);
    return { reply: confirm, session, steps: ['mode_switch'] };
  }

  session.agentMessages = await persistMessages([
    ...session.agentMessages,
    { role: 'user', content: options.userText },
  ]);
  await archiveMessages([{ role: 'user', content: options.userText }]);

  const client = getClient();
  const model = process.env.ROUTERAI_MODEL?.trim() || 'openai/gpt-4o-mini';

  for (let step = 0; step < MAX_STEPS; step++) {
    const system = await buildSystemPrompt(session, date);
    let decision: AgentStep | null = null;

    for (let attempt = 0; attempt <= PARSE_RETRIES; attempt++) {
      const nudge =
        attempt === 0
          ? ''
          : '\n\nПредыдущий ответ был не JSON. Ответь ОДНИМ JSON: status=tool|reply.';
      const completion = await client.chatCompletion({
        model,
        temperature: 0.3,
        maxTokens: 1200,
        messages: [{ role: 'system', content: system + nudge }, ...session.agentMessages],
      });
      try {
        decision = normalizeDecision(parseJsonLoose(completion.content ?? ''));
      } catch {
        decision = null;
      }
      if (decision) break;
    }

    if (!decision) {
      const fallback =
        'Не удалось разобрать ответ модели. Напиши ещё раз или переключи режим: /mode personal | /mode factory';
      session.agentMessages = await persistMessages([
        ...session.agentMessages,
        { role: 'assistant', content: fallback },
      ]);
      await archiveMessages([{ role: 'assistant', content: fallback }]);
      await saveSession(session);
      return { reply: fallback, session, steps };
    }

    if (decision.status === 'reply') {
      const message = (decision.message ?? '').trim() || 'Готово.';
      session.agentMessages = await persistMessages([
        ...session.agentMessages,
        { role: 'assistant', content: message },
      ]);
      await archiveMessages([{ role: 'assistant', content: message }]);
      await saveSession(session);
      steps.push('reply');
      return { reply: message, session, steps };
    }

    const toolName = decision.tool?.trim();
    if (!toolName) {
      session.agentMessages = await persistMessages([
        ...session.agentMessages,
        {
          role: 'user',
          content:
            '[Система] status=tool без поля tool. Вызови tool с именем или ответь status=reply.',
        },
      ]);
      continue;
    }

    if (/cursor|edit_codebase/i.test(toolName)) {
      session.agentMessages = await persistMessages([
        ...session.agentMessages,
        {
          role: 'user',
          content:
            '[Результат инструмента]\nok=false\nCursor/edit_codebase недоступны. Для ссылок используй web_fetch. Для фактов — remember.',
        },
      ]);
      steps.push(`blocked:${toolName}`);
      continue;
    }

    const tool = getTool(toolName, session.agentMode);
    if (!tool) {
      session.agentMessages = await persistMessages([
        ...session.agentMessages,
        {
          role: 'user',
          content: `[Результат инструмента ${toolName}]\nok=false\nИнструмент недоступен в режиме ${session.agentMode}.`,
        },
      ]);
      steps.push(`missing:${toolName}`);
      continue;
    }

    steps.push(`tool:${toolName}`);
    const result = await tool.execute(decision.args ?? {}, {
      session,
      chatId: options.chatId,
      onModeChanged: options.onModeChanged,
    });

    await saveSession(session);
    session.agentMessages = await persistMessages([
      ...session.agentMessages,
      {
        role: 'user',
        content: `[Результат инструмента ${toolName}]\nok=${result.ok}\n${result.summary}`,
      },
    ]);
  }

  const stuck = 'Слишком много шагов. Сформулируй задачу короче или смени режим.';
  session.agentMessages = await persistMessages([
    ...session.agentMessages,
    { role: 'assistant', content: stuck },
  ]);
  await archiveMessages([{ role: 'assistant', content: stuck }]);
  await saveSession(session);
  return { reply: stuck, session, steps };
}
