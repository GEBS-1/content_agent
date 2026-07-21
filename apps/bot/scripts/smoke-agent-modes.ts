/**
 * Smoke: modes + notes + web_fetch + long-term memory (no Telegram/LLM required).
 */
import { resolve } from 'node:path';
import { config } from 'dotenv';
import { detectModeSwitch, modeLabel } from '../src/agent/prompts.js';
import { loadSession, saveSession } from '../src/agent/session.js';
import { defaultSession } from '../src/agent/types.js';
import { getTool } from '../src/tools/registry.js';
import { listNotes, saveNote } from '../src/tools/notes.js';
import { fetchPublicPage } from '../src/tools/web-fetch.js';
import {
  rememberFact,
  updateUserProfile,
  searchArchive,
  archiveMessages,
  compactHistory,
  readMemoryFile,
  readUserFile,
  loadMemoryBlock,
} from '../src/agent/memory.js';
import type { ChatMessage } from '@prepromo/shared';

config({ path: resolve(process.cwd(), '../../.env') });

async function main(): Promise<void> {
  const asserts: string[] = [];

  if (detectModeSwitch('/mode personal') !== 'personal') throw new Error('detect personal failed');
  if (detectModeSwitch('режим завод') !== 'factory') throw new Error('detect factory failed');
  if (detectModeSwitch('Личный помощник') !== 'personal') throw new Error('detect button personal failed');
  if (detectModeSwitch('Контент-завод') !== 'factory') throw new Error('detect button factory failed');
  asserts.push('detectModeSwitch ok');

  let session = defaultSession();
  session.agentMode = 'personal';
  await saveSession(session);
  session = await loadSession();
  if (session.agentMode !== 'personal') throw new Error('session mode not persisted');
  session.agentMode = 'factory';
  await saveSession(session);
  asserts.push(`session ok (${modeLabel(session.agentMode)})`);

  const note = await saveNote('smoke note from agent modes', ['smoke']);
  const notes = await listNotes(5);
  if (!notes.some((n) => n.id === note.id)) throw new Error('note missing');
  asserts.push('notes ok');

  if (!getTool('web_fetch', 'personal')) throw new Error('web_fetch missing in personal');
  if (!getTool('remember', 'personal')) throw new Error('remember missing');
  if (!getTool('search_history', 'factory')) throw new Error('search_history missing');
  if (!getTool('save_note', 'personal')) throw new Error('save_note missing');
  if (getTool('save_note', 'factory')) throw new Error('save_note should be personal-only');
  if (!getTool('list_pending_drafts', 'factory')) throw new Error('list_pending_drafts missing');
  if (!getTool('generate_video', 'factory') || !getTool('generate_video', 'personal')) {
    throw new Error('generate_video missing');
  }
  if (!getTool('schedule_task', 'personal')) throw new Error('schedule_task missing');
  asserts.push('tool gating ok');

  const page = await fetchPublicPage('https://example.com/', 2000);
  if (!page.text.toLowerCase().includes('example')) {
    throw new Error(`unexpected fetch body: ${page.text.slice(0, 120)}`);
  }
  asserts.push(`web_fetch ok title=${page.title || 'n/a'}`);

  if (getTool('edit_codebase', 'personal') || getTool('edit_codebase', 'factory')) {
    throw new Error('edit_codebase must not exist');
  }
  asserts.push('no Cursor tool ok');

  // long-term memory
  await rememberFact('Smoke: PREPROMO bot uses Hermes-style MEMORY.md');
  await updateUserProfile('предпочитает короткие ответы на русском');
  const mem = await readMemoryFile();
  const user = await readUserFile();
  if (!mem.includes('Smoke: PREPROMO')) throw new Error('MEMORY fact missing');
  if (!user.includes('короткие ответы')) throw new Error('USER patch missing');
  const block = await loadMemoryBlock();
  if (!block.includes('MEMORY.md') || !block.includes('USER.md')) {
    throw new Error('memory block incomplete');
  }
  asserts.push('memory files ok');

  await archiveMessages([
    { role: 'user', content: 'unique-smoke-archive-token-xyz' },
    { role: 'assistant', content: 'archived reply' },
  ]);
  const hits = await searchArchive('unique-smoke-archive-token-xyz', 5);
  if (!hits.length) throw new Error('archive search failed');
  asserts.push('archive search ok');

  const many: ChatMessage[] = [];
  for (let i = 0; i < 30; i++) {
    many.push({ role: 'user', content: `old message ${i} about compact-test` });
    many.push({ role: 'assistant', content: `reply ${i}` });
  }
  const kept = await compactHistory(many, 10);
  if (kept.length !== 10) throw new Error(`expected 10 kept, got ${kept.length}`);
  const afterMem = await readMemoryFile();
  if (!afterMem.includes('Digests') && !afterMem.includes('compact-test') && !afterMem.includes('old message')) {
    // digests should mention old content
    throw new Error('compact digest missing');
  }
  asserts.push('compactHistory ok');

  console.log('SMOKE_OK');
  for (const line of asserts) console.log(' -', line);
}

main().catch((error) => {
  console.error('SMOKE_FAIL', error);
  process.exit(1);
});
