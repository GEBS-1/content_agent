import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultSession, type SessionState } from './types.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../data');
const SESSION_PATH = resolve(ROOT, 'session.json');

export async function loadSession(): Promise<SessionState> {
  try {
    const raw = await readFile(SESSION_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<SessionState>;
    return {
      ...defaultSession(),
      ...parsed,
      agentMode: parsed.agentMode === 'personal' ? 'personal' : 'factory',
      agentMessages: Array.isArray(parsed.agentMessages) ? parsed.agentMessages : [],
    };
  } catch {
    return defaultSession();
  }
}

export async function saveSession(session: SessionState): Promise<void> {
  await mkdir(ROOT, { recursive: true });
  const next: SessionState = {
    ...session,
    updatedAt: new Date().toISOString(),
  };
  await writeFile(SESSION_PATH, `${JSON.stringify(next, null, 2)}\n`, 'utf-8');
}
