# Telegram bot agent modes

Один бот, два режима. Переключение **кнопками** (не только текстом).

## Куда нажимать

1. Напиши боту `/start` или `Статус режима`
2. Внизу чата появится клавиатура:
   - **Личный помощник**
   - **Контент-завод**
   - **Статус режима**
3. Либо нажми inline-кнопки под сообщением меню

Также можно текстом: `/mode personal` · `/mode factory`

| Mode | Кнопка | Роль |
|------|--------|------|
| `personal` | Личный помощник | исследования, заметки, разбор ссылок, память |
| `factory` (default) | Контент-завод | черновики / пайплайн |

## Долгосрочная память

Hermes-стиль: `MEMORY.md` + `USER.md` + архив. См. [LONG-TERM-MEMORY.md](./LONG-TERM-MEMORY.md).

## Tools

- Shared: `set_agent_mode`, `web_fetch`, `remember`, `update_memory`, `update_user_profile`, `show_memory`, `search_history`
- Personal: `save_note`, `list_notes`
- Factory: `list_pending_drafts`, `get_pipeline_status`
- **No** Cursor / `edit_codebase`

## Smoke

```bash
pnpm --filter @prepromo/bot smoke:agent
```

## Deploy

```bash
cp .env.example .env   # заполнить TELEGRAM_*, ROUTERAI_*, REDIS_URL, DATABASE_URL
bash scripts/deploy-bot.sh
# или: docker compose up -d --build bot
```

## Phase 2

Google Calendar / Gmail / Contacts — see [PHASE2-GOOGLE.md](./PHASE2-GOOGLE.md).
