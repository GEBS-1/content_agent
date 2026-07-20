# Локальная работа (Windows) vs Cloud Agent

## Что значит «облако»

Cloud Agent = временный Linux-сервер Cursor в интернете (`/workspace`).  
Он **не является** твоим `D:\Python\Github\...`.

| | Cloud Agent | Твой ПК (`D:\...`) |
|--|--|--|
| Файлы `.env` | пропадают при новом запуске | остаются |
| Деплой на VPS | могу, если есть пароль | ты/`npm run deploy` |
| Память бота / модели | только если на VPS | можно хранить локально и синкать |

Поэтому «я уже клал .env» — да, но в **прошлой** облачной сессии. Новая сессия — пустой диск.

## Куда положить проект навсегда

Репозиторий бота/OS: `https://github.com/GEBS-1/content_agent`

### Вариант A (рекомендую) — рядом с content-ferm

В PowerShell:

```powershell
cd D:\Python\Github
git clone https://github.com/GEBS-1/content_agent.git
cd content_agent
git checkout cursor/personal-agent-modes-b988
copy .env.example .env
# заполни .env (Telegram, RouterAI, SERVER_*)
code .   # или открой эту папку в Cursor Desktop (не Cloud)
```

Структура:

```
D:\Python\Github\
  content-ferm\          # старый завод (content_agent_lite и т.д.)
  content_agent\         # новый бот + режимы + память
```

### Вариант B — внутри content-ferm

```powershell
cd D:\Python\Github\content-ferm
git clone https://github.com/GEBS-1/content_agent.git content_agent
cd content_agent
copy .env.example .env
```

Путь: `D:\Python\Github\content-ferm\content_agent\`

## Что хранить локально, чтобы «не создавать заново»

1. **`.env`** — только локально / на VPS, не в git  
2. **Память бота** (скачать с VPS):

```powershell
scp -r root@195.19.7.201:/opt/prepromo/content_agent/apps/bot/data `
  D:\Python\Github\content_agent\apps\bot\data
```

Там: `memories/MEMORY.md`, `USER.md`, `session.json`, архив чата.

3. **Промпты/стили** — в git (`packages/prompts`, docs) — уже в репо.

## Деплой с твоего ПК (файлы не пропадают)

```powershell
cd D:\Python\Github\content_agent
# .env с SERVER_HOST / SERVER_USER / SERVER_PASSWORD / TELEGRAM_* / ROUTERAI_*
bash scripts/deploy-bot.sh
# или см. apps/bot/docs/DEPLOY.md
```

## Как работать со мной дальше

- Открой в **Cursor Desktop** папку `D:\Python\Github\content_agent` (или `content-ferm\content_agent`).  
- Пиши задачи **в обычном чате агента**, не обязательно Cloud.  
- Cloud используй только когда нужен удалённый сервер без твоего ПК — но секреты тогда держи на **VPS**, не рассчитывай на `/workspace/.env`.
