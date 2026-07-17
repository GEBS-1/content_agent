import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface PersonalNote {
  id: string;
  text: string;
  createdAt: string;
  tags: string[];
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../data');
const NOTES_PATH = resolve(ROOT, 'personal-notes.json');

async function loadAll(): Promise<PersonalNote[]> {
  try {
    const raw = await readFile(NOTES_PATH, 'utf-8');
    const data = JSON.parse(raw) as { items?: PersonalNote[] };
    return data.items ?? [];
  } catch {
    return [];
  }
}

async function saveAll(items: PersonalNote[]): Promise<void> {
  await mkdir(ROOT, { recursive: true });
  await writeFile(NOTES_PATH, `${JSON.stringify({ items }, null, 2)}\n`, 'utf-8');
}

export async function saveNote(text: string, tags: string[] = []): Promise<PersonalNote> {
  const items = await loadAll();
  const note: PersonalNote = {
    id: `n-${Date.now()}`,
    text: text.trim(),
    createdAt: new Date().toISOString(),
    tags,
  };
  items.unshift(note);
  await saveAll(items.slice(0, 200));
  return note;
}

export async function listNotes(limit = 20): Promise<PersonalNote[]> {
  const items = await loadAll();
  return items.slice(0, Math.max(1, Math.min(limit, 50)));
}
