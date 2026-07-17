import { mkdir, readFile, writeFile, appendFile, access } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ChatMessage } from '@prepromo/shared';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../data');
const MEM_DIR = resolve(ROOT, 'memories');
const MEMORY_PATH = resolve(MEM_DIR, 'MEMORY.md');
const USER_PATH = resolve(MEM_DIR, 'USER.md');
const ARCHIVE_PATH = resolve(ROOT, 'chat-archive.jsonl');

/** Hermes-style caps — keep focused, not an endless log. */
export const MEMORY_MAX_CHARS = 2200;
export const USER_MAX_CHARS = 1375;

const DEFAULT_MEMORY = `# MEMORY

Проект: PREPROMO (контент-завод + личный ассистент в Telegram).
Режимы: factory (контент) / personal (помощник).
Важно: исследования — через web_fetch, не через Cursor.
`;

const DEFAULT_USER = `# USER

Имя: (не задано)
Язык: русский
Стиль ответов: коротко, по делу
Предпочтения: (добавляй через update_user_profile)
`;

async function ensureFiles(): Promise<void> {
  await mkdir(MEM_DIR, { recursive: true });
  try {
    await access(MEMORY_PATH);
  } catch {
    await writeFile(MEMORY_PATH, DEFAULT_MEMORY, 'utf-8');
  }
  try {
    await access(USER_PATH);
  } catch {
    await writeFile(USER_PATH, DEFAULT_USER, 'utf-8');
  }
}

export async function readMemoryFile(): Promise<string> {
  await ensureFiles();
  return readFile(MEMORY_PATH, 'utf-8');
}

export async function readUserFile(): Promise<string> {
  await ensureFiles();
  return readFile(USER_PATH, 'utf-8');
}

function clamp(text: string, max: number): { text: string; truncated: boolean } {
  const t = text.trim();
  if (t.length <= max) return { text: t, truncated: false };
  // keep head (structure) + note
  const kept = `${t.slice(0, max - 40).trimEnd()}\n\n…(обрезано до ${max} симв.)`;
  return { text: kept, truncated: true };
}

export async function writeMemoryFile(content: string): Promise<{ chars: number; truncated: boolean }> {
  await ensureFiles();
  const { text, truncated } = clamp(content, MEMORY_MAX_CHARS);
  await writeFile(MEMORY_PATH, `${text}\n`, 'utf-8');
  return { chars: text.length, truncated };
}

export async function writeUserFile(content: string): Promise<{ chars: number; truncated: boolean }> {
  await ensureFiles();
  const { text, truncated } = clamp(content, USER_MAX_CHARS);
  await writeFile(USER_PATH, `${text}\n`, 'utf-8');
  return { chars: text.length, truncated };
}

/** Append a fact/bullet into MEMORY under ## Learned (create section if needed). */
export async function rememberFact(fact: string): Promise<{ chars: number; truncated: boolean }> {
  const clean = fact.trim().replace(/^[-*]\s*/, '');
  if (!clean) throw new Error('Пустой факт');
  let mem = await readMemoryFile();
  const bullet = `- ${clean}`;
  if (mem.includes(bullet) || mem.includes(clean)) {
    return { chars: mem.length, truncated: false };
  }
  if (!/^## Learned/m.test(mem)) {
    mem = `${mem.trimEnd()}\n\n## Learned\n`;
  }
  mem = `${mem.trimEnd()}\n${bullet}\n`;
  return writeMemoryFile(mem);
}

/** Merge key=value style preferences into USER.md */
export async function updateUserProfile(patch: string): Promise<{ chars: number; truncated: boolean }> {
  const clean = patch.trim();
  if (!clean) throw new Error('Пустой профиль');
  let user = await readUserFile();
  if (!/^## Updates/m.test(user)) {
    user = `${user.trimEnd()}\n\n## Updates\n`;
  }
  const stamp = new Date().toISOString().slice(0, 10);
  user = `${user.trimEnd()}\n- (${stamp}) ${clean}\n`;
  return writeUserFile(user);
}

export interface ArchiveEntry {
  ts: string;
  role: string;
  content: string;
}

/** Append messages to durable archive (for search). */
export async function archiveMessages(messages: ChatMessage[]): Promise<void> {
  if (!messages.length) return;
  await mkdir(ROOT, { recursive: true });
  const lines = messages.map((m) =>
    JSON.stringify({
      ts: new Date().toISOString(),
      role: m.role,
      content: m.content.slice(0, 4000),
    } satisfies ArchiveEntry),
  );
  await appendFile(ARCHIVE_PATH, `${lines.join('\n')}\n`, 'utf-8');
}

export async function searchArchive(query: string, limit = 8): Promise<ArchiveEntry[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  let raw = '';
  try {
    raw = await readFile(ARCHIVE_PATH, 'utf-8');
  } catch {
    return [];
  }
  const terms = q.split(/\s+/).filter(Boolean);
  const hits: ArchiveEntry[] = [];
  const lines = raw.split('\n').filter(Boolean);
  for (let i = lines.length - 1; i >= 0 && hits.length < limit; i--) {
    try {
      const entry = JSON.parse(lines[i]!) as ArchiveEntry;
      const hay = `${entry.role} ${entry.content}`.toLowerCase();
      if (terms.every((t) => hay.includes(t))) hits.push(entry);
    } catch {
      /* skip bad line */
    }
  }
  return hits;
}

/**
 * Compact overflow chat into MEMORY digest + archive, keep recent slice.
 */
export async function compactHistory(
  messages: ChatMessage[],
  keepRecent: number,
): Promise<ChatMessage[]> {
  if (messages.length <= keepRecent) return messages;
  const dropCount = messages.length - keepRecent;
  const toArchive = messages.slice(0, dropCount);
  const keep = messages.slice(dropCount);

  await archiveMessages(toArchive);

  const digestLines = toArchive
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => {
      const preview = m.content.replace(/\s+/g, ' ').slice(0, 160);
      return `- [${m.role}] ${preview}`;
    })
    .slice(0, 12);

  if (digestLines.length) {
    let mem = await readMemoryFile();
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    if (!/^## Digests/m.test(mem)) {
      mem = `${mem.trimEnd()}\n\n## Digests\n`;
    }
    mem = `${mem.trimEnd()}\n### ${stamp}\n${digestLines.join('\n')}\n`;
    await writeMemoryFile(mem);
  }

  return keep;
}

export async function loadMemoryBlock(): Promise<string> {
  const [memory, user] = await Promise.all([readMemoryFile(), readUserFile()]);
  return `## Долгосрочная память (MEMORY.md)\n${memory.trim()}\n\n## Профиль пользователя (USER.md)\n${user.trim()}`;
}
