/**
 * Smoke: mode switch + notes + web_fetch (no Telegram, no LLM required for core tools).
 */
import { resolve } from 'node:path';
import { config } from 'dotenv';
import { detectModeSwitch, modeLabel } from '../src/agent/prompts.js';
import { loadSession, saveSession } from '../src/agent/session.js';
import { defaultSession } from '../src/agent/types.js';
import { getTool } from '../src/tools/registry.js';
import { listNotes, saveNote } from '../src/tools/notes.js';
import { fetchPublicPage } from '../src/tools/web-fetch.js';

config({ path: resolve(process.cwd(), '../../.env') });

async function main(): Promise<void> {
  const asserts: string[] = [];

  // 1) phrase detection
  if (detectModeSwitch('/mode personal') !== 'personal') throw new Error('detect personal failed');
  if (detectModeSwitch('режим завод') !== 'factory') throw new Error('detect factory failed');
  if (detectModeSwitch('Личный помощник') !== 'personal') throw new Error('detect button personal failed');
  if (detectModeSwitch('Контент-завод') !== 'factory') throw new Error('detect button factory failed');
  asserts.push('detectModeSwitch ok');

  // 2) session persistence
  let session = defaultSession();
  session.agentMode = 'personal';
  await saveSession(session);
  session = await loadSession();
  if (session.agentMode !== 'personal') throw new Error('session mode not persisted');
  session.agentMode = 'factory';
  await saveSession(session);
  asserts.push(`session ok (${modeLabel(session.agentMode)})`);

  // 3) notes
  const note = await saveNote('smoke note from agent modes', ['smoke']);
  const notes = await listNotes(5);
  if (!notes.some((n) => n.id === note.id)) throw new Error('note missing');
  asserts.push('notes ok');

  // 4) tools available by mode
  if (!getTool('web_fetch', 'personal')) throw new Error('web_fetch missing in personal');
  if (!getTool('save_note', 'personal')) throw new Error('save_note missing');
  if (getTool('save_note', 'factory')) throw new Error('save_note should be personal-only');
  if (!getTool('list_pending_drafts', 'factory')) throw new Error('list_pending_drafts missing');
  asserts.push('tool gating ok');

  // 5) web_fetch against a public page
  const page = await fetchPublicPage('https://example.com/', 2000);
  if (!page.text.toLowerCase().includes('example')) {
    throw new Error(`unexpected fetch body: ${page.text.slice(0, 120)}`);
  }
  asserts.push(`web_fetch ok title=${page.title || 'n/a'}`);

  // 6) hard block simulation — Cursor tools must not be registered
  if (getTool('edit_codebase', 'personal') || getTool('edit_codebase', 'factory')) {
    throw new Error('edit_codebase must not exist');
  }
  asserts.push('no Cursor tool ok');

  console.log('SMOKE_OK');
  for (const line of asserts) console.log(' -', line);
}

main().catch((error) => {
  console.error('SMOKE_FAIL', error);
  process.exit(1);
});
