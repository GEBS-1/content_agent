# Phase 2 — Google integrations (planned)

Not implemented in this PR. After personal/factory modes are stable:

## Scope

- OAuth 2.0 for Google account of the admin
- Tools (personal mode only):
  - `calendar_list` / `calendar_create`
  - `mail_list` / `mail_draft` (send only after explicit confirmation)
  - `contacts_search` (readonly first)
- Token store on server only (`.env` / encrypted file), never commit secrets

## Env (preview)

```
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=
GOOGLE_TOKEN_PATH=apps/bot/data/google-token.json
```

## Safety

- Destructive actions require user confirmation phrase («да, отправь», «создай событие»).
- Start with readonly scopes, then widen.
