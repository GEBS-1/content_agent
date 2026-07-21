import type { AgentStep } from './types.js';

/** Strip ``` / ```json fences and trim. */
export function stripCodeFences(text: string): string {
  let t = text.trim();
  if (t.startsWith('```')) {
    t = t.replace(/^```(?:json|JSON)?\s*\r?\n?/, '');
    t = t.replace(/\r?\n?```\s*$/, '');
  }
  return t.trim();
}

function parseJsonLoose(text: string): unknown {
  const trimmed = stripCodeFences(text);
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      const slice = trimmed.slice(start, end + 1);
      try {
        return JSON.parse(slice);
      } catch {
        // trailing commas / soft fixes
        const softened = slice.replace(/,\s*([}\]])/g, '$1');
        return JSON.parse(softened);
      }
    }
    throw new Error('not json');
  }
}

function asString(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return undefined;
}

/**
 * Normalize many model shapes into AgentStep.
 * Supports status/tool/reply and loose aliases (type, action, content, text, response).
 */
export function normalizeDecision(raw: unknown): AgentStep | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const statusRaw = asString(obj.status) ?? asString(obj.type) ?? asString(obj.action);
  let status: 'tool' | 'reply' | null =
    statusRaw === 'tool' || statusRaw === 'function' || statusRaw === 'call'
      ? 'tool'
      : statusRaw === 'reply' || statusRaw === 'message' || statusRaw === 'final' || statusRaw === 'answer'
        ? 'reply'
        : null;

  // Implicit: has tool name → tool; has message-like field → reply
  if (!status) {
    if (typeof obj.tool === 'string' && obj.tool.trim()) status = 'tool';
    else if (
      asString(obj.message) !== undefined ||
      asString(obj.content) !== undefined ||
      asString(obj.text) !== undefined ||
      asString(obj.response) !== undefined
    ) {
      status = 'reply';
    }
  }

  if (!status) return null;

  if (status === 'reply') {
    const message =
      asString(obj.message) ??
      asString(obj.content) ??
      asString(obj.text) ??
      asString(obj.response) ??
      '';
    return {
      status: 'reply',
      thought: asString(obj.thought),
      message,
    };
  }

  const tool = asString(obj.tool) ?? asString(obj.name) ?? asString(obj.function);
  let args: Record<string, unknown> = {};
  if (obj.args && typeof obj.args === 'object' && !Array.isArray(obj.args)) {
    args = obj.args as Record<string, unknown>;
  } else if (obj.arguments && typeof obj.arguments === 'object' && !Array.isArray(obj.arguments)) {
    args = obj.arguments as Record<string, unknown>;
  } else if (typeof obj.arguments === 'string') {
    try {
      const parsed = JSON.parse(obj.arguments) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        args = parsed as Record<string, unknown>;
      }
    } catch {
      /* ignore */
    }
  }

  return {
    status: 'tool',
    thought: asString(obj.thought),
    tool,
    args,
  };
}

export function parseDecisionFromModelText(text: string): AgentStep | null {
  const raw = (text ?? '').trim();
  if (!raw) return null;

  try {
    const decision = normalizeDecision(parseJsonLoose(raw));
    if (decision) return decision;
  } catch {
    /* fall through */
  }

  // Truncated JSON: salvage "message":"..."
  const msgMatch = raw.match(/"message"\s*:\s*"((?:\\.|[^"\\])*)"/);
  if (msgMatch?.[1]) {
    try {
      const message = JSON.parse(`"${msgMatch[1]}"`) as string;
      if (message.trim()) return { status: 'reply', message };
    } catch {
      /* ignore */
    }
  }

  return null;
}

/** True if text looks like the model tried (and failed) to emit JSON. */
export function looksLikeBrokenJson(text: string): boolean {
  const t = stripCodeFences(text).trim();
  if (!t.startsWith('{')) return false;
  if (t.includes('"status"') || t.includes('"tool"') || t.includes('"message"')) return true;
  return t.startsWith('{') && !t.includes('\n\n') && t.length < 80;
}

/**
 * If JSON protocol fails, treat plain model text as a user-facing reply.
 * Avoids the dead-end "Не удалось разобрать ответ модели".
 */
export function fallbackReplyFromRaw(text: string): AgentStep | null {
  const raw = (text ?? '').trim();
  if (!raw) return null;
  if (looksLikeBrokenJson(raw) && raw.length < 40) return null;

  // Prefer content after a failed JSON blob if both exist
  const fenceEnd = raw.lastIndexOf('```');
  if (raw.startsWith('```') && fenceEnd > 3) {
    const after = raw.slice(fenceEnd + 3).trim();
    if (after.length > 20) return { status: 'reply', message: after };
  }

  return { status: 'reply', message: stripCodeFences(raw) };
}
