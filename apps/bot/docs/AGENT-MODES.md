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
| `personal` | Личный помощник | исследования, заметки, разбор ссылок |
| `factory` (default) | Контент-завод | черновики / пайплайн |

## Tools

- Shared: `set_agent_mode`, `web_fetch`
- Personal: `save_note`, `list_notes`
- Factory: `list_pending_drafts`, `get_pipeline_status`
- **No** Cursor / `edit_codebase`

## Smoke

```bash
pnpm --filter @prepromo/bot smoke:agent
```

## Phase 2

Google Calendar / Gmail / Contacts — see [PHASE2-GOOGLE.md](./PHASE2-GOOGLE.md).
