# Telegram bot agent modes

One bot, two modes (session file `apps/bot/data/session.json`):

| Mode | Switch | Role |
|------|--------|------|
| `factory` (default) | `/mode factory`, «режим завод» | Content plant: drafts / pipeline status |
| `personal` | `/mode personal`, «режим личный», «работай как помощник» | Work assistant: `web_fetch`, notes |

## Tools

- Shared: `set_agent_mode`, `web_fetch`
- Personal: `save_note`, `list_notes`
- Factory: `list_pending_drafts`, `get_pipeline_status`
- **No** Cursor / `edit_codebase` — research uses `web_fetch` only

## Smoke

```bash
pnpm --filter @prepromo/bot smoke:agent
```

## Phase 2

Google Calendar / Gmail / Contacts — see [PHASE2-GOOGLE.md](./PHASE2-GOOGLE.md).
