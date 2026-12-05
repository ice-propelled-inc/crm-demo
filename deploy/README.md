# Установка на VPS (Docker)

Пакет ставит весь проект на один сервер вместо GitHub Pages и облачного Supabase:
self-hosted Supabase (официальный Docker Compose), Edge Functions проекта, страницы из `docs/` и HTTPS через Caddy.
Место сервера — Toronto (см. `docs/demo-process.md`, раздел 10.5).

## Что в папке

| Файл | Назначение |
|---|---|
| `docker-compose.override.yml` | Добавки к официальному compose Supabase: Caddy, закрытые порты Kong/пулера, секреты функций |
| `Caddyfile` | HTTPS; `/rest`, `/realtime`, `/storage`, `/functions` → Kong, остальное — страницы |
| `env.project.example` | Переменные проекта (домен, PIN, ключи Vapi/Twilio/Deepgram/LLM…) без значений |
| `functions-main/index.ts` | Роутер edge-runtime; вебхуки `twilio-voice`, `vapi-webhook`, `telnyx-voice` без JWT, как в `supabase/config.toml` |
| `scripts/install.sh` | Первая установка |
| `scripts/update.sh` | Обновление кода, функций, страниц и миграций |
| `scripts/backup.sh` | `pg_dump` и архив файлов Storage, хранит 14 дней (cron, 03:30) |
| `scripts/reminders.sh` | `admin` → `reminders` каждые 15 минут (cron) |

На сервере создаются `deploy/stack/` (compose, `.env`, данные), `deploy/backups/`. В git они не попадают.

## Требования

- VPS: Ubuntu 22.04/24.04, 2 vCPU, 4 ГБ RAM, 20+ ГБ диска, открыты порты 80 и 443.
- Домен: A-запись указывает на IP сервера до установки (иначе Caddy не получит сертификат).

## Установка

```bash
git clone <адрес репозитория> /opt/crm && cd /opt/crm
sudo bash deploy/scripts/install.sh      # 1-й запуск: создаёт deploy/stack/.env и останавливается
sudo nano deploy/stack/.env              # заполнить DOMAIN и секреты в конце файла
sudo bash deploy/scripts/install.sh      # 2-й запуск: запуск стека, миграции, cron
```

Ключи базы и JWT (`POSTGRES_PASSWORD`, `JWT_SECRET`, `ANON_KEY`, `SERVICE_ROLE_KEY`, пароль Studio) скрипт
генерирует сам. Anon-ключ подставляется в `config.js` всех страниц автоматически.

Версия Supabase по умолчанию — ветка `master`; скрипт печатает commit. Чтобы зафиксировать версию:
`SUPABASE_REF=<commit> sudo -E bash deploy/scripts/install.sh`.

## После установки

1. Перенести данные из облачного Supabase (если нужны):
   `pg_dump` облачной базы (схема `public`) → `docker compose exec -T db psql -U postgres -d postgres`
   в `deploy/stack`; файлы бакета `recordings` скопировать в `deploy/stack/volumes/storage`.
2. Переразвернуть ассистентов Vapi для каждого бизнеса: `scripts/deploy_vapi_assistant.py` с новым адресом
   функций `https://<домен>/functions/v1`.
3. В Twilio заменить вебхуки номеров и SIP Domain на `https://<домен>/functions/v1/twilio-voice?biz=<бизнес>`.
4. Открыть `https://<домен>/crm-demo-local/` и проверить звонок, чат и перехват.

## Обслуживание

```bash
sudo bash deploy/scripts/update.sh                 # после git push: код, функции, страницы, миграции
sudo bash deploy/scripts/update.sh --stack         # то же + свежие файлы Supabase
cd deploy/stack && docker compose logs -f functions   # логи функций
```

Studio (админка базы) наружу не открыта: `ssh -L 8000:127.0.0.1:8000 root@<сервер>`, затем
`http://localhost:8000`, логин и пароль — `DASHBOARD_USERNAME` / `DASHBOARD_PASSWORD` из `.env`.

Восстановление из копии: `pg_restore -U postgres -d postgres --clean` из `deploy/backups/db-*.dump`
(через `docker compose exec -T db`), и распаковать `storage-*.tar.gz` в `deploy/stack/volumes/`.
