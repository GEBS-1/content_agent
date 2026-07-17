# Long-term memory (Hermes-style)

Файлы на диске бота (`apps/bot/data/`, gitignored):

| File | Role | Cap |
|------|------|-----|
| `memories/MEMORY.md` | факты о проекте / договорённости / digests | ~2200 chars |
| `memories/USER.md` | профиль и предпочтения пользователя | ~1375 chars |
| `chat-archive.jsonl` | полный архив реплик для поиска | unlimited |
| `session.json` | короткий живой контекст (~24–40 msgs) | rolling |
| `personal-notes.json` | явные заметки | 200 items |

## Tools

- `remember` — добавить факт в MEMORY
- `update_memory` — перезаписать MEMORY
- `update_user_profile` — добавить в USER
- `show_memory` — показать оба файла
- `search_history` — поиск по `chat-archive.jsonl`

## Auto-compact

Когда диалог длиннее лимита, старые сообщения:
1. пишутся в архив;
2. кратко попадают в `## Digests` внутри MEMORY;
3. в сессии остаются только недавние.

## UX tip

Скажи боту: «запомни, что …» или «всегда отвечай коротко» — в personal он должен вызвать `remember` / `update_user_profile`.
