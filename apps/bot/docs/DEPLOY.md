# Deploy PREPROMO Telegram bot

## Что нужно в `.env` (корень репо)

```
TELEGRAM_BOT_TOKEN=...
TELEGRAM_ADMIN_CHAT_ID=...
ROUTERAI_API_KEY=...
ROUTERAI_MODEL=openai/gpt-4o-mini
BOT_STANDALONE=1
```

`BOT_STANDALONE=1` — личный ассистент + память **без Redis/Postgres**.  
Для factory approve/rewrite нужен Redis + `BOT_STANDALONE=0` + `DATABASE_URL`.

## Быстрый деплой на VPS / машине

```bash
git clone https://github.com/GEBS-1/content_agent.git
cd content_agent
git checkout cursor/personal-agent-modes-b988   # или main после merge
cp .env.example .env
# заполни токены
bash scripts/deploy-bot.sh
```

Скрипт: install → build → smoke → `systemctl --user` unit `prepromo-bot` (или nohup).

## Docker

```bash
cp .env.example .env   # токены
docker compose up -d --build bot
```

Данные памяти: volume `bot_data` → `MEMORY.md` / `USER.md` / archive.

## Проверка

В Telegram: `/start` → кнопки режимов → «запомни, что я предпочитаю короткие ответы».
