import { prisma } from '@prepromo/database';
import { listNotes, saveNote } from './notes.js';
import { fetchPublicPage } from './web-fetch.js';
import {
  rememberFact,
  updateUserProfile,
  searchArchive,
  readMemoryFile,
  readUserFile,
  writeMemoryFile,
  MEMORY_MAX_CHARS,
  USER_MAX_CHARS,
} from '../agent/memory.js';
import type { AgentMode, ToolContext, ToolDefinition, ToolResult } from '../agent/types.js';

function ok(summary: string, data?: Record<string, unknown>): ToolResult {
  return { ok: true, summary, data };
}

function fail(summary: string): ToolResult {
  return { ok: false, summary };
}

const TOOLS: ToolDefinition[] = [
  {
    name: 'set_agent_mode',
    description: 'Переключить режим: factory (контент-завод) или personal (личный помощник).',
    parameters: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['factory', 'personal'] },
      },
      required: ['mode'],
    },
    modes: ['factory', 'personal'],
    async execute(args, ctx) {
      const mode = args.mode === 'personal' ? 'personal' : args.mode === 'factory' ? 'factory' : null;
      if (!mode) return fail('mode: factory | personal');
      ctx.session.agentMode = mode;
      if (ctx.onModeChanged) await ctx.onModeChanged(mode);
      return ok(`Режим: ${mode === 'personal' ? 'личный' : 'завод'}`, { mode });
    },
  },
  {
    name: 'remember',
    description:
      'Записать устойчивый факт в долгосрочную MEMORY.md (проект, решения, договорённости). Лимит ~2200 символов.',
    parameters: {
      type: 'object',
      properties: { fact: { type: 'string' } },
      required: ['fact'],
    },
    modes: ['factory', 'personal'],
    async execute(args) {
      const fact = typeof args.fact === 'string' ? args.fact.trim() : '';
      if (!fact) return fail('Пустой fact');
      try {
        const r = await rememberFact(fact);
        return ok(
          `Запомнил в MEMORY.md (${r.chars}/${MEMORY_MAX_CHARS} симв.)${r.truncated ? ' [обрезано]' : ''}`,
        );
      } catch (error) {
        return fail(error instanceof Error ? error.message : String(error));
      }
    },
  },
  {
    name: 'update_memory',
    description: 'Полностью перезаписать MEMORY.md (будь краток, лимит ~2200).',
    parameters: {
      type: 'object',
      properties: { content: { type: 'string' } },
      required: ['content'],
    },
    modes: ['factory', 'personal'],
    async execute(args) {
      const content = typeof args.content === 'string' ? args.content : '';
      if (!content.trim()) return fail('Пустой content');
      const r = await writeMemoryFile(content);
      return ok(`MEMORY.md обновлён (${r.chars}/${MEMORY_MAX_CHARS})${r.truncated ? ' [обрезано]' : ''}`);
    },
  },
  {
    name: 'update_user_profile',
    description: 'Добавить предпочтение/факт о пользователе в USER.md (стиль, имя, привычки). Лимит ~1375.',
    parameters: {
      type: 'object',
      properties: { patch: { type: 'string' } },
      required: ['patch'],
    },
    modes: ['factory', 'personal'],
    async execute(args) {
      const patch = typeof args.patch === 'string' ? args.patch.trim() : '';
      if (!patch) return fail('Пустой patch');
      try {
        const r = await updateUserProfile(patch);
        return ok(`USER.md обновлён (${r.chars}/${USER_MAX_CHARS})${r.truncated ? ' [обрезано]' : ''}`);
      } catch (error) {
        return fail(error instanceof Error ? error.message : String(error));
      }
    },
  },
  {
    name: 'show_memory',
    description: 'Показать текущие MEMORY.md и USER.md.',
    parameters: { type: 'object', properties: {}, required: [] },
    modes: ['factory', 'personal'],
    async execute() {
      const [memory, user] = await Promise.all([readMemoryFile(), readUserFile()]);
      return ok(`=== MEMORY.md ===\n${memory}\n=== USER.md ===\n${user}`);
    },
  },
  {
    name: 'search_history',
    description: 'Поиск по архиву прошлых сообщений (долгосрочный лог диалога).',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        limit: { type: 'number' },
      },
      required: ['query'],
    },
    modes: ['factory', 'personal'],
    async execute(args) {
      const query = typeof args.query === 'string' ? args.query.trim() : '';
      if (!query) return fail('Пустой query');
      const limit = typeof args.limit === 'number' ? args.limit : 8;
      const hits = await searchArchive(query, limit);
      if (!hits.length) return ok('Ничего не найдено в архиве.');
      return ok(
        hits
          .map(
            (h, i) =>
              `${i + 1}. [${h.ts}] ${h.role}: ${h.content.slice(0, 280)}${h.content.length > 280 ? '…' : ''}`,
          )
          .join('\n\n'),
      );
    },
  },
  {
    name: 'save_note',
    description: 'Сохранить личную заметку (personal).',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
      },
      required: ['text'],
    },
    modes: ['personal'],
    async execute(args) {
      const text = typeof args.text === 'string' ? args.text.trim() : '';
      if (!text) return fail('Пустая заметка');
      const tags = Array.isArray(args.tags)
        ? args.tags.filter((t): t is string => typeof t === 'string').slice(0, 8)
        : [];
      const note = await saveNote(text, tags);
      return ok(`Заметка сохранена: ${note.id}`, { id: note.id });
    },
  },
  {
    name: 'list_notes',
    description: 'Список последних личных заметок.',
    parameters: {
      type: 'object',
      properties: { limit: { type: 'number' } },
      required: [],
    },
    modes: ['personal'],
    async execute(args) {
      const limit = typeof args.limit === 'number' ? args.limit : 10;
      const notes = await listNotes(limit);
      if (!notes.length) return ok('Заметок пока нет.');
      const lines = notes.map(
        (n, i) => `${i + 1}. [${n.id}] ${n.text.slice(0, 200)}${n.text.length > 200 ? '…' : ''}`,
      );
      return ok(lines.join('\n'));
    },
  },
  {
    name: 'web_fetch',
    description:
      'Скачать публичную веб-страницу (статья, VK и т.п.) и вернуть текст для анализа. НЕ использует Cursor.',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        max_chars: { type: 'number' },
      },
      required: ['url'],
    },
    modes: ['personal', 'factory'],
    async execute(args) {
      const url = typeof args.url === 'string' ? args.url.trim() : '';
      if (!url) return fail('Нужен url');
      try {
        const maxChars = typeof args.max_chars === 'number' ? args.max_chars : 8000;
        const page = await fetchPublicPage(url, maxChars);
        return ok(
          `URL: ${page.url}\nTitle: ${page.title || '—'}\nTruncated: ${page.truncated}\n\n${page.text}`,
          { url: page.url, title: page.title },
        );
      } catch (error) {
        return fail(error instanceof Error ? error.message : String(error));
      }
    },
  },
  {
    name: 'list_pending_drafts',
    description: 'Черновики контента со статусом PENDING_REVIEW (завод).',
    parameters: { type: 'object', properties: {}, required: [] },
    modes: ['factory'],
    async execute() {
      try {
        const drafts = await prisma.contentDraft.findMany({
          where: { status: 'PENDING_REVIEW' },
          orderBy: { createdAt: 'desc' },
          take: 10,
          select: { id: true, title: true, createdAt: true, status: true },
        });
        if (!drafts.length) return ok('Нет черновиков на ревью.');
        return ok(
          drafts
            .map((d) => `• ${d.title} (${d.id.slice(0, 8)}…) · ${d.createdAt.toISOString().slice(0, 10)}`)
            .join('\n'),
        );
      } catch (error) {
        return fail(
          `Черновики недоступны: Postgres на сервере не запущен. ` +
            `Переключись на «Личный помощник». ` +
            `${error instanceof Error ? error.message : String(error)}`,
        );
      }
    },
  },
  {
    name: 'get_pipeline_status',
    description: 'Краткий статус контент-пайплайна: counts по статусам черновиков.',
    parameters: { type: 'object', properties: {}, required: [] },
    modes: ['factory'],
    async execute() {
      try {
        const groups = await prisma.contentDraft.groupBy({
          by: ['status'],
          _count: { _all: true },
        });
        if (!groups.length) return ok('Черновиков ещё нет.');
        return ok(groups.map((g) => `${g.status}: ${g._count._all}`).join('\n'));
      } catch (error) {
        return fail(
          `Контент-пайплайн без Postgres (localhost:5432 не запущен). ` +
            `Для идей/исследований — «Личный помощник». Утренний Trend Scout идёт отдельным таймером. ` +
            `Технически: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    },
  },
];

const TOOL_MAP = new Map(TOOLS.map((t) => [t.name, t]));

export function getTool(name: string, mode: AgentMode): ToolDefinition | undefined {
  const tool = TOOL_MAP.get(name);
  if (!tool) return undefined;
  if (!tool.modes.includes(mode)) return undefined;
  return tool;
}

export function toolsPromptBlock(mode: AgentMode): string {
  return TOOLS.filter((t) => t.modes.includes(mode))
    .map((t) => `- ${t.name}: ${t.description}`)
    .join('\n');
}

export function listToolNames(mode: AgentMode): string[] {
  return TOOLS.filter((t) => t.modes.includes(mode)).map((t) => t.name);
}

export type { ToolContext };
