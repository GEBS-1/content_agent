import { prisma } from '@prepromo/database';
import { listNotes, saveNote } from './notes.js';
import { fetchPublicPage } from './web-fetch.js';
import { generateAndSendVideo } from './video.js';
import { publishToVk, vkConfigured } from './vk-publish.js';
import {
  addJob,
  cancelJob,
  listJobs,
  parseRunAt,
} from './schedule-store.js';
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
  {
    name: 'generate_video',
    description:
      'Сгенерировать короткое видео через RouterAI (grok-imagine-video) и ПРИСЛАТЬ файл в Telegram. Опция publish_to_vk=true — сразу выложить это видео на стену группы ВКонтакте (caption = текст поста). Долго (1–5+ мин). Если нужно «завтра в 7:00» — schedule_task, НЕ обещай словами.',
    parameters: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'Промпт на английском или русском: визуал сцены, товар, стиль, движение камеры.',
        },
        caption: {
          type: 'string',
          description: 'Подпись к видео в Telegram и текст поста во VK (если publish_to_vk).',
        },
        aspect_ratio: { type: 'string', enum: ['9:16', '16:9', '1:1'] },
        publish_to_vk: {
          type: 'boolean',
          description: 'true = после генерации опубликовать во ВКонтакте автоматически.',
        },
      },
      required: ['prompt'],
    },
    modes: ['factory', 'personal'],
    async execute(args) {
      const prompt = typeof args.prompt === 'string' ? args.prompt.trim() : '';
      if (prompt.length < 10) return fail('Нужен подробный prompt');
      const caption = typeof args.caption === 'string' ? args.caption : undefined;
      const arRaw = typeof args.aspect_ratio === 'string' ? args.aspect_ratio : '9:16';
      const aspectRatio = arRaw === '16:9' || arRaw === '1:1' ? arRaw : '9:16';
      const publishToVkFlag = args.publish_to_vk === true || args.publish_to_vk === 'true';
      if (publishToVkFlag && !vkConfigured()) {
        return fail(
          'publish_to_vk запрошен, но VK не настроен: нужны VK_ACCESS_TOKEN и VK_GROUP_ID в .env.',
        );
      }
      try {
        void generateAndSendVideo({
          prompt,
          caption,
          aspectRatio,
          publishToVk: publishToVkFlag,
        }).catch((error) => {
          console.error('[generate_video]', error);
        });
        return ok(
          publishToVkFlag
            ? 'Генерация видео + публикация во VK ЗАПУЩЕНЫ. Файл придёт в Telegram, затем пост на стену группы (1–5 мин).'
            : 'Генерация видео ЗАПУЩЕНА в фоне. Файл придёт в Telegram когда RouterAI закончит (обычно 1–5 мин). Не обещай другое время — это сейчас.',
        );
      } catch (error) {
        return fail(error instanceof Error ? error.message : String(error));
      }
    },
  },
  {
    name: 'publish_vk',
    description:
      'Опубликовать пост на стену группы ВКонтакте (wall.post). Можно с видео: use_latest_video=true (последнее из data/videos) или video_path. Для «сгенерируй и выложи» лучше generate_video(publish_to_vk=true). НЕ отказывай — вызывай этот инструмент.',
    parameters: {
      type: 'object',
      properties: {
        message: { type: 'string', description: 'Текст поста на стене VK' },
        use_latest_video: {
          type: 'boolean',
          description: 'Прикрепить последнее сгенерированное видео из data/videos',
        },
        video_path: { type: 'string', description: 'Абсолютный путь к локальному .mp4 (если известен)' },
      },
      required: ['message'],
    },
    modes: ['factory', 'personal'],
    async execute(args) {
      const message = typeof args.message === 'string' ? args.message.trim() : '';
      if (!message) return fail('Нужен message — текст поста');
      const useLatest =
        args.use_latest_video === true || args.use_latest_video === 'true';
      const videoPath = typeof args.video_path === 'string' ? args.video_path.trim() : undefined;
      try {
        const result = await publishToVk({
          message,
          videoPath,
          useLatestVideo: useLatest,
        });
        return ok(
          `Опубликовано во VK: ${result.url}` +
            (result.videoPath ? `\nВидео: ${result.videoPath}` : ''),
          { postId: result.postId, url: result.url },
        );
      } catch (error) {
        return fail(error instanceof Error ? error.message : String(error));
      }
    },
  },
  {
    name: 'schedule_task',
    description:
      'Поставить задачу в реальный планировщик бота (файл scheduled-jobs.json + тикер). Типы: reminder | generate_video. Для generate_video можно publish_to_vk=true — в срок сгенерирует И выложит во VK. Обязательно для любых «завтра в 7:00 / через час».',
    parameters: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['reminder', 'generate_video'] },
        run_at: {
          type: 'string',
          description:
            'Когда выполнить: ISO, или "2026-07-22 07:00" (МСК), или "завтра в 7:00".',
        },
        prompt: { type: 'string', description: 'Для generate_video — промпт ролика' },
        caption: { type: 'string', description: 'Подпись / текст поста во VK' },
        message: { type: 'string', description: 'Для reminder — текст напоминания' },
        aspect_ratio: { type: 'string', enum: ['9:16', '16:9', '1:1'] },
        publish_to_vk: {
          type: 'boolean',
          description: 'Для generate_video: true = после генерации опубликовать во VK',
        },
      },
      required: ['type', 'run_at'],
    },
    modes: ['factory', 'personal'],
    async execute(args) {
      const type = args.type === 'reminder' || args.type === 'generate_video' ? args.type : null;
      if (!type) return fail('type: reminder | generate_video');
      const runAtRaw = typeof args.run_at === 'string' ? args.run_at : '';
      const when = parseRunAt(runAtRaw);
      if (!when) return fail(`Не разобрал run_at: ${runAtRaw}`);
      if (when.getTime() < Date.now() - 60_000) {
        return fail(`run_at уже в прошлом: ${when.toISOString()}`);
      }

      if (type === 'generate_video') {
        const prompt = typeof args.prompt === 'string' ? args.prompt.trim() : '';
        if (prompt.length < 10) return fail('Для generate_video нужен prompt');
        const caption = typeof args.caption === 'string' ? args.caption : undefined;
        const arRaw = typeof args.aspect_ratio === 'string' ? args.aspect_ratio : '9:16';
        const aspectRatio = arRaw === '16:9' || arRaw === '1:1' ? arRaw : '9:16';
        const publishToVkFlag = args.publish_to_vk === true || args.publish_to_vk === 'true';
        if (publishToVkFlag && !vkConfigured()) {
          return fail(
            'publish_to_vk запрошен, но VK не настроен: нужны VK_ACCESS_TOKEN и VK_GROUP_ID в .env.',
          );
        }
        const job = await addJob({
          type,
          runAt: when.toISOString(),
          prompt,
          caption,
          aspectRatio,
          publishToVk: publishToVkFlag,
        });
        return ok(
          publishToVkFlag
            ? `Запланировано видео+VK id=${job.id.slice(0, 8)} на ${when.toISOString()} (UTC). Бот сам сгенерирует, пришлёт в Telegram и выложит во VK.`
            : `Запланировано видео id=${job.id.slice(0, 8)} на ${when.toISOString()} (UTC). МСК ≈ +3ч. Бот сам сгенерирует и пришлёт файл.`,
          { id: job.id, runAt: job.runAt },
        );
      }

      const message = typeof args.message === 'string' ? args.message.trim() : '';
      if (!message) return fail('Для reminder нужен message');
      const job = await addJob({
        type,
        runAt: when.toISOString(),
        message,
      });
      return ok(`Напоминание id=${job.id.slice(0, 8)} на ${when.toISOString()}`, {
        id: job.id,
        runAt: job.runAt,
      });
    },
  },
  {
    name: 'list_scheduled_tasks',
    description: 'Список активных запланированных задач бота (pending/running).',
    parameters: { type: 'object', properties: {}, required: [] },
    modes: ['factory', 'personal'],
    async execute() {
      const jobs = await listJobs(false);
      if (!jobs.length) return ok('Активных задач нет.');
      return ok(
        jobs
          .map(
            (j) =>
              `• ${j.id.slice(0, 8)} · ${j.type} · ${j.status} · ${j.runAt}` +
              (j.prompt ? ` · prompt=${j.prompt.slice(0, 60)}…` : '') +
              (j.message ? ` · ${j.message.slice(0, 60)}` : ''),
          )
          .join('\n'),
      );
    },
  },
  {
    name: 'cancel_scheduled_task',
    description: 'Отменить pending-задачу по id (полный UUID или префикс 8 символов).',
    parameters: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
    },
    modes: ['factory', 'personal'],
    async execute(args) {
      const id = typeof args.id === 'string' ? args.id.trim() : '';
      if (!id) return fail('Нужен id');
      const jobs = await listJobs(true);
      const match = jobs.find((j) => j.id === id || j.id.startsWith(id));
      if (!match) return fail('Задача не найдена');
      const cancelled = await cancelJob(match.id);
      if (!cancelled || cancelled.status !== 'cancelled') {
        return fail(`Нельзя отменить (статус ${match.status})`);
      }
      return ok(`Отменено: ${match.id.slice(0, 8)} (${match.type})`);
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
