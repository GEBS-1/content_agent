/** Trend analysis prompt template — used by Trend Agent. */
export function trendAnalysisPrompt(headlines: string[]): string {
  return `Проанализируй заголовки AI-новостей и оцени каждый от 1 до 10 по релевантности для русскоязычной аудитории, которая интересуется:
- обзорами AI-технологий и инструментов
- практическим применением AI
- способами монетизации (SaaS, услуги, контент, автоматизация, фриланс, агентства)

Высокий score (8-10): новые модели, API, no-code AI, инструменты для бизнеса, кейсы заработка, автоматизация маркетинга/контента.
Низкий score (1-4): общая политика, этика без практики, корпоративные саммиты без конкретного продукта, чистое академическое образование без монетизации.

Заголовки:
${headlines.map((h, i) => `${i + 1}. ${h}`).join('\n')}

Верни ТОЛЬКО JSON-массив без markdown:
[{"headline":"...","score":N,"reason":"кратко: почему score и угол монетизации"}]`;
}

/** Editorial post generation prompt — used by Content Agent. */
export function editorialPostPrompt(input: {
  headline: string;
  summary?: string | null;
  sourceName: string;
  sourceUrl?: string | null;
}): string {
  return `Напиши пост для VK: обзор AI-технологии + разбор вариантов монетизации.

Тренд: ${input.headline}
Источник: ${input.sourceName}
${input.sourceUrl ? `Ссылка: ${input.sourceUrl}` : ''}
${input.summary ? `Контекст: ${input.summary}` : ''}

Формат ответа — ТОЛЬКО JSON без markdown:
{"title":"цепляющий заголовок до 100 символов","body":"текст 900-1300 символов с абзацами через \\n\\n","monetization":"2-4 предложения: конкретные способы заработка на этой технологии"}

Структура body:
1) Hook — что за технология и почему сейчас важна (1-2 предложения)
2) Кому полезно (создатели контента, маркетологи, разработчики, агентства)
3) 3-5 способов монетизации — конкретно (подписка, услуги, white-label, контент-ферма, API-обёртка, обучение и т.д.)
4) Один практический шаг «с чего начать сегодня»

Тон: разбор для предпринимателя/создателя, не академическая статья. Без кликбейта и пустого хайпа.`;
}

/** Regenerate post for the same trend with feedback. */
export function rewritePostPrompt(input: {
  headline: string;
  summary?: string | null;
  sourceName: string;
  previousTitle: string;
  previousBody: string;
  feedback?: string;
}): string {
  return `Перепиши пост для VK по той же теме. Фокус: обзор AI-технологии + монетизация.

Тренд: ${input.headline}
Источник: ${input.sourceName}
${input.summary ? `Контекст: ${input.summary}` : ''}

Предыдущая версия (не повторяй дословно):
Заголовок: ${input.previousTitle}
Текст: ${input.previousBody}
${input.feedback ? `Пожелания редактора: ${input.feedback}` : 'Сделай живее, больше конкретики по монетизации, меньше «журнального» тона.'}

Формат ответа — ТОЛЬКО JSON без markdown:
{"title":"...","body":"...","monetization":"..."}`;
}

/** Video/image prompt generation — used by Media Agent. */
export function mediaPromptsPrompt(input: { title: string; body: string; count?: number }): string {
  const count = input.count ?? 3;
  return `На основе поста про AI-технологию и монетизацию создай ${count} промпта для коротких видео.

Пост: ${input.title}

${input.body}

Верни ТОЛЬКО JSON-массив без markdown:
[{"title":"короткое название видео","type":"VIDEO_PROMPT","prompt":"детальный промпт для генерации 15-30 сек видео"}]

Требования:
- углы: обзор инструмента, how-to заработка, до/после автоматизации
- промпты на русском, конкретные сцены
- без упоминания брендов-конкурентов`;
}
