# Стек демо-стенда (crm-demo)

## Frontend
- **Пульт оператора** (`desk/`, публикуется в корень `docs/`) → TypeScript 7 → React 19, Vite 8, Tailwind CSS 4 и библиотеки:
  - zustand 5 — состояние;
  - Radix UI (`radix-ui`) — меню, окна, боковые панели (Sheet), переключатели (ToggleGroup), подсказки; по образцу shadcn/ui;
  - cmdk — палитра команд (Ctrl+K);
  - tw-animate-css — анимации появления и закрытия окон и панелей;
  - lucide-react — иконки;
  - motion — анимации;
  - sonner — всплывающие уведомления;
  - clsx и tailwind-merge — классы стилей;
  - qrcode — QR-код;
  - @supabase/supabase-js 2.119 — база и Realtime;
  - шрифт Inter (@fontsource-variable/inter).
- **Софтфон и звонки из браузера** (загружаются с CDN во время работы) → JavaScript:
  - @twilio/voice-sdk 2.11.2;
  - @telnyx/webrtc 2.27.10;
  - @vapi-ai/web 2.7.1.
- **Старые страницы** (`crm-demo-local/`) → обычный JavaScript без фреймворка + с CDN: supabase-js 2.45.4 и те же Twilio, Telnyx и Vapi SDK.

## Backend
- **Edge Functions** (`supabase/functions/`: admin, chat, vapi-webhook, twilio-voice, telnyx-voice, fake-call, observe, twilio-token, telnyx-token, deepgram-token) → TypeScript → Deno (Supabase Edge Runtime) + @supabase/supabase-js 2.45.4. Внешние API вызываются через обычный `fetch`, без их SDK.
- **Скрипт деплоя ассистента** (`scripts/deploy_vapi_assistant.py`) → Python 3 → только стандартная библиотека (`urllib`, `argparse`, `json`).
- **Сборка пульта** (`desk/scripts/`) → JavaScript → Node.js 22+.
- **Самостоятельный хостинг на VPS** (`deploy/`, `docker-compose.yml`) → Docker Compose, Caddy 2.8, node:22-alpine.

## DB
- **Данные стенда** → SQL (`supabase/migrations/`) → Supabase PostgreSQL с Row Level Security, Realtime и Storage (хранилище записей разговоров).
- **Для VPS** → PostgreSQL 16 (pgvector/pgvector:pg16) или Supabase на своём сервере.

## External
- **Голосовой ИИ** → Vapi (REST API): модель OpenAI gpt-4o-mini, голос Vapi «Elliot», распознавание Deepgram nova-3.
- **Телефония** → Twilio Voice (основная), Telnyx (запасная).
- **Распознавание речи для подсказок администратору** → Deepgram (WebSocket).
- **ИИ чата и подсказок** → LLM с OpenAI-совместимым API (секреты `LLM_BASE_URL` и `LLM_MODEL`).
- **Уведомления** → Twilio SMS, Resend (почта).
- **Хостинг** → GitHub Pages (фронтенд), Supabase Cloud (база и функции).

В репозитории есть ещё одно приложение — AI-chat-helper (`app/`, `frontend/`): Python, FastAPI, PostgreSQL с pgvector и два React 18 SPA. В этот список оно не входит.
