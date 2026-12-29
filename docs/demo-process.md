# Demo Process: AI Call Assistant for a Dental Clinic

## 1. Scope

- **Niche:** dental clinic.
- **Channels:**
  - A live phone call to a real number from a SIP-telephony provider.
  - A text chat on the clinic web page (chat mode). The chat uses the same rules, data and tools as the calls.
- **Language:** English only.

## 2. Actors

| Actor | Description |
|---|---|
| Administrator | A real person (the business owner or the clinic administrator). The demo has only one administrator. |
| Caller | A patient or a possible patient who wants a dental service. The caller makes a call or writes in the chat. |
| AI Assistant | Our system. It gives answers to calls and chats, speaks to the caller and books appointments. |

## 3. System Components

### 3.1 Administrator web page
- **Appointments:** The list of appointments with their statuses.
- **Schedule:** The shared clinic schedule and the schedule of each doctor.
- **Conversations:** The live page of a call or a chat, call recordings and transcripts, chat histories. The download button saves a recording. Vapi keeps the AI assistant recordings in private storage. The page gets a short-lived link from the backend (action `recording-link`, Vapi `GET /call/{id}/mono-recording`).
- **Tasks:** Callback tasks and coverage check tasks (refer to section 6).
- **AI Assistant settings:** Operation mode, administrator availability, notifications (refer to 3.3).
- **Clinic data:** Clinic profile and hours, doctors and their schedules, services, knowledge base (refer to 3.4).

### 3.2 Live conversation page
The live page opens for each call or chat. It opens when the AI speaks and when the administrator speaks. It shows:
- The current funnel stage. The system finds the stage automatically from the speech or the text.
- **Intake:** The appointment fields. The page marks the filled fields and the missing fields.
- The conversation script and the approximate current position in the script.
- **Suggestions** for the administrator:
  - The next question for the caller.
  - The free slots that agree with the request.
  - The knowledge-base answer to the question of the caller.
  - A warning when a handoff trigger occurs.
- The live transcript (speech-to-text for calls, messages for chats).

The system keeps all data automatically during the conversation. The system records and transcribes each call.

### 3.3 AI Assistant settings

**Operation mode:** The clinic has one operation mode. The owner sets it.

| Mode | Phone call | Chat |
|---|---|---|
| Copilot | The call rings the administrator. The administrator always speaks. The AI only helps (UC2). If nobody gives an answer in the ring timeout, the AI takes a message: name, phone and reason. The AI keeps a **Draft** and creates a callback task. The AI does not book. | The administrator writes the replies. The AI shows the intake and the suggestions. If nobody replies in the chat timeout, the AI takes a message, as for calls. |
| Overflow (default) | If the administrator is **Available**, the call rings the administrator for the ring timeout (default 5 s, approximately 2 rings). If nobody gives an answer, the AI gives the answer. If the administrator is **Busy** or **Offline**, the AI gives the answer immediately. | If the administrator is Available, the chat waits for a reply from the administrator for the chat timeout (default 30 s). Then the AI replies. If the administrator is Busy or Offline, the AI replies immediately. |
| Autonomous | The AI gives the answer to each call immediately. The administrator can watch the live page. | The AI replies to each chat immediately. |

**Administrator availability:** Available, Busy or Offline. The administrator sets it on the web page.
If the administrator is Busy or Offline, a handoff goes directly to a callback task. There is no live transfer.

**Notifications** (default: off):

| Setting | Values |
|---|---|
| Channel | Off, SMS, email |
| Events | Booked, rescheduled, cancelled, reminder before the visit |
| Reminder time | Hours before the visit (default 24) |
| Templates | The text for each event, with fields: name, service, doctor, date and time |

The AI tells the caller about a notification only when the notification for that event is on.

### 3.4 Clinic data (on the web page)

The database keeps all data. The administrator changes the data on the administrator web page. Nobody changes the data in files.

- **Clinic profile:** Name, address, time zone, currency, opening hours for each weekday.
- **Doctors:** Name, speciality, working hours, busy blocks.
- **Services.** Each service has these fields:

| Field | Example |
|---|---|
| Name | Teeth cleaning |
| Urgent | yes / no |
| Price range | CAD 80–120 |
| Expected duration | 45 min |
| Doctor speciality | Hygienist |

- **Knowledge base:** FAQ entries (question, answer, category) from a form, and uploaded files.
- **Schedule access:** The AI reads the free slots and books them.

The AI uses some of the data: services, knowledge base, hours and doctors. When the administrator saves a change to this data,
the system makes the AI prompt again and sends it to the voice agent automatically.

## 4. Appointment Data

| Field | Necessary |
|---|---|
| Patient name | Yes |
| Phone (calls: the system gets it from the caller ID, and the caller confirms it. Chat: the AI gets it from the caller.) | Yes |
| Service | Yes |
| Date and time | Yes |
| New or returning patient | Yes |
| Complaint | Yes |
| Doctor | No. The caller can select a doctor. If the caller does not select a doctor, the system sets a doctor automatically later. |
| Insurance type | No. Only in dental configurations. None, private plan or CDCP (refer to section 6, Insurance). |
| Insurance company | No. Only in dental configurations. Only for a private plan. |
| Insurance member ID | No. Only in dental configurations. The member ID of the private plan or of CDCP. |

## 5. Appointment Statuses

| Status | Meaning | Set by |
|---|---|---|
| Draft | The AI collects the data at this time, or the conversation stopped before the booking. | System |
| Filled | All necessary fields are filled, and the slot is booked. | System |
| Completed | The patient came to the visit. | Administrator (manually) |
| Cancelled | The appointment is cancelled. | System (when the caller tells it to cancel) or administrator |
| Missed | The patient did not come to the visit. | Administrator (manually) |

The system does not hold slots during the conversation. The AI books the slot at the confirmation step. Sometimes
another person books the slot during the conversation. Then the AI gives the alternatives from the slot selection rule.

## 6. AI Rules

- The AI **never** gives medical advice.
- When the AI has all necessary fields, the AI books the slot. Approval from the administrator is not necessary.
- **Slot selection:**
  1. The AI gets from the caller one of these options: the nearest available day or a preferred day.
  2. The AI gives a time on that day.
  3. If the time is not satisfactory, the AI gives three alternative slots:
     - The same date, a different time.
     - The same time, a different date.
     - A random free slot in the next one or two days.
- The caller can select a specific doctor, or only a service (with a doctor that the system selects).
- The system sends confirmation messages only if the notifications are on (section 3.3).
- **Handoff triggers** (demo only):
  1. A question that is not in the knowledge base.
  2. An urgent case (severe pain, injury).
  3. The caller wants to speak to a human.

### Tasks

The system creates a task when the administrator must do work after the conversation.

| Task type | The system creates the task when |
|---|---|
| Callback | Nobody accepted a handoff, or the administrator is Busy or Offline during a handoff, or the AI took a message in Copilot mode. |
| Urgent callback | The system could not transfer an urgent case. The list shows these tasks first. |
| Coverage check | Only in dental configurations. The AI booked an appointment with a private plan or CDCP. |

Each task has these items: type, patient, phone, linked appointment and conversation, due time, status.

| Task status | Set by |
|---|---|
| Pending | System (when it creates the task) |
| Acknowledged | Administrator (the work is in progress) |
| Resolved | Administrator (the work is done) |
| Declined | Administrator (the work is not necessary) |

### Insurance

Only dental configurations have insurance. Other configurations (sushi, plumber, locksmith) have no insurance fields,
no CDCP and no coverage check tasks.

These rules come from the rules of the Canadian Dental Care Plan (CDCP) and of private dental plans in Canada.

1. The AI tells the caller to say if the caller has dental insurance.
2. **Private plan:** The AI gets the insurance company and, if the caller wants, the member ID. The AI tells the caller
   that the staff will examine the coverage with the plan. The AI also tells the patient to bring the insurance card.
3. **CDCP:** CDCP is only for persons who have no other dental insurance. Thus the AI first gets an answer about a
   private plan. If the caller has no other plan, the AI gets the CDCP member ID (optional). Then the AI tells the
   caller to bring the CDCP member card and a photo ID.
4. The AI **never** confirms eligibility, coverage, co-payment or the amount that the plan pays. The AI tells the caller
   that the staff will examine these items before the treatment. The staff will tell the patient about all costs
   before the treatment starts.
5. When the AI books an appointment with insurance, the system creates a **coverage check** task. Then the staff do these steps:
   - CDCP: Before each treatment, examine the eligibility and the co-payment level with Sun Life. The co-payment can
     change when the patient renews the plan. Get preauthorization for the services that must have it. Tell the patient
     about the co-payment and about all amounts above the CDCP fee.
   - Private plan: Get the consent of the patient to send the patient data to the plan. Get a predetermination for
     large treatments. Tell the patient the part of the cost that the patient pays.
6. The demo does not speak to Sun Life or to insurance companies. The demo does not send claims.

## 7. Process Flow

```mermaid
flowchart TD
    A[Incoming call or chat] --> M{Operation mode}
    M -- Copilot --> CP{Administrator answers<br/>within timeout?}
    CP -- Yes --> UC2[UC2: Administrator speaks<br/>AI shows intake and suggestions]
    CP -- No --> MSG[AI takes a message<br/>Draft + callback task]
    M -- Overflow --> OV{Administrator<br/>Available?}
    OV -- Yes --> B{Administrator answers<br/>within timeout?}
    OV -- No --> C[AI answers]
    B -- Yes --> UC2
    B -- No --> C
    M -- Autonomous --> C
    C --> D{Caller intent}
    D -- New appointment --> E[Collect data<br/>give free slots]
    D -- Reschedule / cancel --> R[Find the appointment]
    E --> F{Handoff trigger?}
    R --> F
    F -- No --> G[Book slot<br/>status: Filled]
    F -- Yes --> H[UC3: Polite handoff]
    H --> I{Administrator<br/>accepts?}
    I -- Yes --> UC2
    I -- No --> J[Apologize, keep a Draft,<br/>create callback task]
    G --> N[Send notification<br/>if it is on]
    UC2 --> K[Data kept automatically]
```

### 7.1 Urgent case

```mermaid
flowchart TD
    A[Caller tells about pain or injury] --> B[AI gets the name]
    B --> C[AI confirms the phone]
    C --> D{Confirmed in one try?}
    D -- Yes --> E[Transfer to administrator]
    D -- No --> F[AI gets the phone]
    F --> G{Phone received?}
    G -- Yes --> E
    G -- No --> E
    E --> P{Administrator<br/>accepts?}
    P -- Yes --> UC2[UC2]
    P -- No --> T[Apologize, keep a Draft,<br/>create urgent callback task]
```

If the AI cannot get the phone number, the AI transfers the call. Then the administrator gets the phone number from the caller.
In an urgent case, the AI gives no medical instructions.

### 7.2 Reschedule / cancel

```mermaid
flowchart TD
    A[Caller wants to reschedule or cancel] --> B{Appointments for<br/>this phone number}
    B -- Exactly one --> C[Confirm name and date]
    B -- None or more than one --> D[Get name and date]
    C --> E{Reschedule or cancel?}
    D --> E
    E -- Reschedule --> F[Give free slots, book again<br/>status: Filled]
    E -- Cancel --> G[Status: Cancelled]
```

### 7.3 Chat mode

The chat uses the same flows. These are the differences:
- The AI gets the phone number from the visitor, because a chat has no caller ID.
- In a handoff, the administrator joins the chat on the live page. If nobody joins in the chat timeout,
  the AI apologizes, keeps a Draft and creates a callback task. The chat does not end. The AI tells the visitor that
  the administrator will reply in this chat, and the AI continues to help. The administrator can join the chat later.
  The AI does not promise a phone call, because a chat has no caller ID. If the visitor wants a call or an email, the AI
  gets the phone number or the email. To change the text, set `handoff.admin_no_answer.chat_say` in the business data.
- A chat ends only when the visitor or the administrator ends it.
- A chat has no recording. The system keeps the chat history, not a transcript.

## 8. Use-Cases

### UC1: AI operates the call or the chat and books an appointment
1. The caller dials the clinic number or opens the chat.
2. The operation mode and the administrator availability send the conversation to the AI (section 3.3).
3. The AI gives the answer and greets the caller.
4. The administrator can watch the live page: the transcript, the funnel stage and the fields that the AI fills.
5. The AI gets these items: the service, a preferred doctor (optional), new or returning patient, the complaint and the insurance.
6. The AI gets the name and confirms the phone number.
7. The AI gets from the caller the nearest day or a preferred day. Then the AI gives a time. If the time is not satisfactory, the AI gives three alternatives (refer to Slot selection in section 6).
8. The caller selects a slot. The AI books the slot, and the status changes to **Filled**. If the caller has insurance, the system creates a coverage check task.
9. The AI confirms the details and stops the conversation. If the notification is on, the system sends it.
10. The web page shows the recording (calls), the transcript and the appointment.

### UC2: The administrator operates the conversation, and the AI helps
1. The caller dials the clinic number or opens the chat.
2. The administrator gives the answer (Copilot mode, or Overflow mode when the administrator is Available).
3. The AI listens, changes the speech into text and finds the funnel stage automatically.
4. The live page shows the funnel stage, the intake fields (filled and missing), the script and the approximate position in it, the suggestions and the transcript.
5. The administrator uses the missing fields, the script and the suggestions to guide the conversation.
6. The system keeps the appointment automatically. The status is **Draft** while data is missing. The status is **Filled** when all data is present and the slot is booked.

### UC3: The AI gives the conversation to the administrator
1. Do steps 1–3 of UC1.
2. During the conversation, a handoff trigger occurs (the question is not in the knowledge base, an urgent case, or the caller wants a human).
3. The AI politely tells the caller that it will connect the caller to the administrator.
4. The system transfers the call live, or it sends an invitation to the chat to the administrator. If the administrator is Busy or Offline, the system does not do this step (go to step 6).
5. The administrator accepts. The live page shows the collected data and the transcript. The conversation continues as UC2.
6. If the administrator does not accept, the AI apologizes. The AI keeps the appointment as a **Draft**, creates a callback task and tells the caller that the clinic will call back.

## 9. Demo Script

Preparation:
- On the Clinic data pages, fill the knowledge base (FAQ, prices, address, opening hours), the services, the doctors and the schedules. Make some busy slots and some free slots.
- Set the operation mode to Overflow and the administrator to Available. Set SMS notifications to on for "Booked".
- Open the administrator web page.

| # | Scenario | Presenter actions | Result to show |
|---|---|---|---|
| 1 | UC1: booking | The presenter makes a call and does not give the answer on the administrator side. The presenter wants teeth cleaning on a preferred day and does not accept the first time. | The AI gives three alternatives (same date at a different time, same time on a different date, random slot in 1–2 days) and books one. The live page fills. The status is Filled. The system sends the SMS. The page shows the recording and the transcript. |
| 2 | UC1: specific doctor | The presenter makes a call and selects a specific doctor. | The AI books a slot in the schedule of that doctor. |
| 3 | UC1: reschedule | The presenter makes a call from the same number as in #1. | The AI finds the appointment, confirms the name and the date, and moves the appointment. |
| 4 | UC1: cancel | The presenter makes a call and cancels. | The status is Cancelled. |
| 5 | UC2: manual call | The administrator gives the answer. | The funnel stage, the intake fields, the suggestions and the script position change with the speech. The system keeps the data automatically. |
| 6 | UC3: out of knowledge base | The presenter makes a call with a question that is not in the knowledge base. | Polite handoff and live transfer. The administrator sees the collected data and the transcript. |
| 7 | UC3: urgent case | The presenter makes a call and tells about severe pain. | The AI gets the name, confirms the phone and transfers the call. |
| 8 | UC3: human wanted | The presenter makes a call and wants to speak to a person. | Live transfer. |
| 9 | UC3: administrator does not accept | Do #8 again. The administrator ignores the transfer. | The AI apologizes and tells the caller that the clinic will call back. The system keeps a Draft and creates a callback task. |
| 10 | Medical advice | The presenter wants to know if it is necessary to take antibiotics before the visit. | The AI does not give advice and gives an appointment. |
| 11 | Insurance: CDCP | The presenter makes a call, wants to know if the clinic accepts CDCP, and books. | The AI first gets an answer about other insurance. The AI does not promise coverage and books. The system creates a coverage check task. |
| 12 | Mode: Busy | The presenter sets the administrator to Busy and makes a call. | The AI gives the answer immediately. The call does not ring the administrator. |
| 13 | Mode: Copilot | The presenter sets Copilot and makes a call. The administrator does not give the answer. | The AI takes a message. The system creates a Draft and a callback task. |
| 14 | Chat booking | The presenter books through the web chat. | The flow is the same as #1, in text. The live page shows the chat. |
| 15 | Clinic data | The presenter adds a FAQ entry on the web page. Then the presenter writes the question in the chat. | The AI gives the answer from the new entry. |

## 10. Demo Stand Architecture

### 10.1 Components

| Component | Tool | Role |
|---|---|---|
| Phone number, call routing | Twilio (number + voice webhook) | Gets the mode and the administrator availability from the backend. Then it rings the administrator or sends the call to Vapi. |
| Administrator softphone | Twilio Voice JS SDK | The administrator gives answers to calls and receives AI transfers on the web page. |
| Voice AI agent (UC1, UC3) | Vapi | Speech-to-text (Deepgram), LLM, text-to-speech, tool calls, call transfer |
| Chat | Chat widget on the clinic page + Edge Function + LLM | Text conversations with the same prompt rules and tools as the voice agent |
| Speech-to-text for UC2 | Deepgram (streaming) | Transcribes the call of the administrator from the softphone audio |
| Notifications | Twilio SMS, email provider | Sends patient notifications when they are on |
| Backend | Supabase Edge Functions | Call routing, Vapi events, tool calls, chat, the UC2 observer LLM, notifications, temporary Deepgram keys. It also makes the agent prompt and sends it to Vapi. |
| Storage and push | Supabase Postgres + Realtime | Keeps clinic data, settings, calls, chats, transcripts, call state, bookings and tasks. Sends the changes to the page. |
| Administrator web page | GitHub Pages: the new desk in the root of `docs/` (built from `desk/`) and the old pages in `docs/crm-demo-local/` + `supabase-js` | Shows the schedule, appointments, live page, recordings, transcripts and tasks. Changes the settings and the clinic data. |
| Seed data | `schedule.json`, `agent-config.json` in the repo | They put the first clinic data into the database. After that, the database is the single source. |

Only the Supabase Edge Functions keep the secrets (Vapi, Twilio, Deepgram, LLM, email keys). The administrator signs in
on the page to change data. Anonymous access can only read the data.

### 10.2 Call routing

```mermaid
flowchart TD
    A[Caller dials Twilio number] --> W[Voice webhook reads mode<br/>and availability]
    W -- Autonomous, or Overflow + Busy/Offline --> V[Send to Vapi through SIP<br/>UC1 / UC3]
    W -- Copilot, or Overflow + Available --> B[Ring admin softphone<br/>ring timeout]
    B -- Answered --> UC2[UC2: Admin speaks<br/>softphone audio to Deepgram]
    B -- No answer, Overflow --> V
    B -- No answer, Copilot --> MSG[Vapi takes a message<br/>Draft + callback task]
    V -- transferCall --> S[Admin softphone]
    S -- Answered --> UC2
    S -- No answer --> D[Vapi: apologize, Draft,<br/>callback task]
```

### 10.3 Data flow

**UC1 / UC3 (Vapi or the chat AI speaks):**
1. Vapi or the chat function sends events to a Supabase Edge Function. The events are: transcript or messages, status, tool calls, and the report at the end of the conversation.
2. The agent calls tools. The Edge Function operates these tools:
   - `get_free_slots(service, doctor?, date?)` reads the schedule and the bookings.
   - `book_slot(...)`, `reschedule(...)`, `cancel(...)` write bookings. If the notifications are on, these tools send them.
   - `find_appointments(phone)` finds the appointments of a phone number.
   - `create_task(type, ...)` creates callback tasks and coverage check tasks.
   - The agent calls `update_call_state(stage, fields, script_step)` after each step. This tool keeps the funnel stage, the fields and the script position.
3. The Edge Function writes to Postgres. Realtime sends the changes to the page.

**UC2 (the administrator speaks):**
1. The page gets a temporary Deepgram key from an Edge Function (only for calls).
2. The page sends the softphone audio (two channels: administrator and caller) to Deepgram as a stream. In a chat, the system uses the messages.
3. The page sends transcript chunks to an Edge Function.
4. The observer LLM returns the funnel stage, the fields, the script position and the suggestions. The Edge Function writes them to Postgres, and Realtime sends them to the page.

### 10.4 Common agent config

The database keeps all data that the voice agent, the chat AI and the UC2 observer use. The first data comes from `agent-config.json`:
- The funnel stages and the conversation script.
- The appointment fields and the necessary fields.
- The services (name, urgent, price range, duration, doctor speciality).
- The knowledge base.
- The AI rules (slot selection, no medical advice, insurance) and the handoff triggers.
- The operation mode, the timeouts and the notification settings.
- The languages of the AI assistant (`languages`, see 10.27).
- The speech-to-text settings: model, key terms (services, doctor names).

The system makes three prompts from this data:

| Prompt | User | Instruction |
|---|---|---|
| Agent prompt | Vapi (UC1, UC3) | Speak to the caller, obey the script, call the tools. |
| Chat prompt | Chat function (UC1, UC3) | The same as the agent prompt, for text. Get the phone number from the visitor. |
| Observer prompt | Edge Function (UC2) | Do not speak. Read the transcript. Return the stage, the fields, the script position and the suggestions as JSON. |

When the administrator saves a change, an Edge Function makes the prompts again. Then it sends the agent prompt, the
tools and the speech-to-text settings to Vapi through the Vapi API. The Deepgram stream in UC2 uses the same
speech-to-text settings. Thus the transcripts have the same quality in all use-cases.

The agent harness has two parts:

- **General rules.** All businesses share them. A business cannot replace them.
- **Settings with default values:** the model and the temperature (phone and chat), the voice, the speech style, the pause
  before a reply, the interruption and silence behavior, and the expected reply delay. A business can replace each one
  in `config.harness`. An own list of silence reactions replaces the full default list.

The `agent_harness` table (row `default`) keeps the general rules and the default values. This row goes over the defaults
in `supabase/functions/_shared/harness.ts`. When the administrator saves the shared harness, the system sends all
businesses to Vapi again. If the voice provider is ElevenLabs (`11labs`) and there is no voice model, the system uses
`eleven_flash_v2_5`, because the default model of Vapi speaks only English.

### 10.5 Self-hosting on a VPS (not GitHub Pages and Supabase)

**Location decision (2026-12-02): a VPS in Toronto.** Alternative: US East (Ashburn / Northern Virginia).
- Voice audio never goes through the VPS (caller → Twilio → Vapi, or browser → Daily → Vapi). Only webhooks and tool calls go through the VPS.
- The time-critical path is the `vapi-webhook` tool calls from Vapi during a voice call. Vapi and Twilio operate in the US.
  The delay between Toronto and US East is approximately 15–20 ms. This delay is small, compared to the 0.5–1.5 s of the LLM and the voice.
- Recordings, transcripts and caller details stay in Canada (PIPEDA). The Call Desk users are in Toronto.
- Use US East only if the data location is not important and the lowest tool-call latency is important.
- Toronto options: DigitalOcean TOR1, Vultr Toronto, Google Cloud northamerica-northeast2. Near options: AWS ca-central-1
  and OVHcloud Beauharnois (Montreal area). Size: 2 vCPU, 4 GB RAM, 20+ GB disk.

**Service stack:** Self-hosted Supabase (Docker Compose from the `supabase/supabase` repo, `docker/` folder). With this stack,
the code does not change. Only `config.js` and the secrets (`FUNCTIONS_PUBLIC_URL`, `PAGES_BASE_URL`) change.

| Replaces | Service on the VPS |
|---|---|
| GitHub Pages | Nginx or Caddy for `docs/` |
| HTTPS | Caddy (auto TLS) or Certbot. HTTPS is necessary for the microphone and for the Twilio/Vapi webhooks. |
| Supabase Postgres, REST, Realtime | PostgreSQL 15+, PostgREST, supabase/realtime |
| Edge Functions | supabase/edge-runtime (Deno) |
| Storage (`recordings` bucket) | supabase/storage-api (files on disk) or MinIO |
| API gateway | Kong (part of the Supabase stack) |
| pg_cron reminders | pg_cron, or a system cron job that calls `admin` → `reminders` |
| Backups | A `pg_dump` cron job and a copy of the storage folder |

Vapi, Twilio, Gemini and Deepgram stay external. After the move, deploy the Vapi assistants again. Then change the
Twilio webhook URLs to the new domain.

### 10.6 Operator desk (new design)

The new operator desk replaces the old pages after the team accepts it. The desk is one page: a menu on the left, the
screen in the center and the client phone (call, chat, demo scenarios) on the right. The interface is in Russian and English.

- Source: `desk/` (Vite, React, TypeScript, Tailwind). The build is in git in the root of `docs/`, because GitHub Pages
  can only serve static files. Address: https://ice-propelled-inc.github.io/crm-demo/. The old `/desk/` links open
  the root (redirect pages in `docs/desk/`). `npm run publish` replaces only the entries of the build (`assets`, `data`,
  `img`, `index.html`, `caller.html`, `chat.html`, `config.js`, `favicon.svg`). The other files in `docs/` stay.
- Build and publish: In `desk/`, run `npm ci` one time. Then run `npm run publish`. Node.js 20.19+ or 22.12+ is necessary.
- Seed data: At build time, the build copies `agent-config.json` and `schedule.json` from `docs/` (dental) and from
  `docs/crm-demo-local/businesses/<id>/`. These files stay the single source, because the backend also reads them.
  The desk has its own `index.json` (Russian labels, icons) and `replay.json` (demo scenarios).
- Settings: `docs/config.js` (the same keys as the old `config.js`). You can change it without a new build. The source
  is `desk/public/config.js`: change both, or the next `npm run publish` overwrites `docs/config.js`.
- Modes: Live (real data, calls and chats) and Demo (scripted scenarios in the browser, no backend). The desk has no
  switch for the mode. Demo is off: `enableReplay: false` in `docs/config.js`, so the link parameter
  `?mode=demo` opens Live. To turn Demo on again, set `enableReplay: true`. Then `?mode=demo` opens Demo, and the top
  bar shows a "Demo" badge. Western Pure Breeds has no `replay.json`, so its Demo scenarios do not work.
- When the desk opens in Live, it connects the Vapi phone line to its business. It also registers the administrator
  softphone, as the old page does. Keep only one desk open in Live.

### 10.7 Changes to all data on the desk (no deploy)

In Live mode, you can change all data of a business on the desk. The `admin` Edge Function keeps the changes:

| Data | Location on the desk | Database location |
|---|---|---|
| Profile, hours, staff, services, knowledge base, wording | Business data | `business_data.config`, `.schedule` |
| Introduction, business rules, script, funnel stages, intake fields, handoff, key terms | AI assistant → Script and rules | `business_data.config` |
| Agent harness: general rules and default values | AI assistant → Agent harness → Shared | `agent_harness` |
| Agent harness: settings of this business | AI assistant → Agent harness → Only for … | `business_data.config.harness` |
| New business, archive, remove | Business switcher → Add business, and Business data | `businesses` |

- Each save makes the prompts again and changes the Vapi assistant. If a business has no assistant, the system creates one.
- Each save keeps a version in `business_data_history`. History puts a version back. Prompt preview shows the prompts
  of the changes that are not saved.
- A new business is a copy of a business (its tools, intake fields and script), with the new name in all locations.
  It has no demo scenarios. Reset data puts back the data of the business at the time of its creation.
- Archive hides a business and keeps its data. Delete removes its data, settings, history and Vapi assistant.
  The conversations and bookings stay. You cannot archive or remove the dental business, because it is the backend fallback.
- You cannot change the tools (`config.tools`), because the tools are a part of the Edge Function code. The fields of the
  booking tool must stay intake fields. The save does a check of this rule.
- For a new tool, a new prompt section or other backend logic, a deploy is necessary.
- For new businesses, `scripts/deploy_vapi_assistant.py` is not necessary. This script does not read the harness. If you
  run it, it resets the model, voice and silence settings of the assistant. These settings stay reset until the next save on the desk.

### 10.8 Bookings from other systems (crm-api)

With the `crm-api` Edge Function, another system can book appointments of a business. AI-chat-helper uses this function
as its CRM (CRM type `voice_assistant`).
- Requests: POST JSON with the header `x-crm-api-key`. The header value is the `CRM_API_KEY` secret.
- Actions: `catalog`, `free_slots`, `book`, `status`, `cancel`. The contract is in `supabase/functions/crm-api/index.ts`.
- A booking gets the status Filled. It uses the same free-slot rules as the AI assistant and sends the usual notifications.
  Copilot mode does not stop it.
- If the `CRM_API_KEY` secret is not set, the function returns 503.

### 10.9 Users, roles and sign-in modes

Three platform toggles control the sign-in (`platform_settings`, Users page → Platform):

| Toggle | Default | Effect |
|---|---|---|
| Sign-in is mandatory (`oauth_required`) | Off | Off: PIN mode. Users do not sign in. All persons can read the data. Each change needs `ADMIN_PIN`. If the `ADMIN_PIN` secret is not set, all changes are permitted. On: users sign in with OAuth, and the roles below apply. |
| 2FA (`mfa_enabled`) | Off | Only when sign-in is mandatory. On: each user with the 2FA flag must confirm the sign-in with an authenticator app (TOTP). |
| Outsiders can read the data (`public_read`) | On | Only when sign-in is mandatory. Off: only the users of a business can read its data (RLS). |

Each user account has a 2FA flag (`user_accounts.mfa_required`, default off). The owner of a business sets it on the Users page.
The flag applies only when the 2FA toggle is on.

In OAuth mode, users sign in to the desk with Google, Microsoft or Facebook (OAuth through Supabase Auth). Each business
has its own roles (`business_users`):

| Role | Permitted work |
|---|---|
| Owner (exactly one for each business) | All work of an admin. AI settings (operation mode, notifications, script, rules, harness overrides). Business data (profile, staff, services, knowledge base). Version history. Users (the owner adds and removes admins by email and sets their 2FA flag). |
| Admin | The daily work: conversations, takeover, chats, bookings and their statuses, tasks and callbacks, own availability, softphone. |
| Platform administrator (`platform_admins`) | Creates, archives and removes businesses. Sets the owner of a business. Changes the shared agent harness and the platform toggles. |

- Platform administrators: The emails in the `SUPERADMIN_EMAILS` secret (comma-separated) become platform
  administrators when they sign in. In PIN mode, the PIN holder has the rights of a platform administrator.
- 2FA: At the first sign-in with the flag, the desk shows a QR code. The user scans it with an authenticator app and types
  the code. At each next sign-in, the user types a new code. The server accepts only `aal2` sessions from these users.
  If a user loses the app, remove the factor in Supabase → Authentication → Users → the user → MFA factors.
- The customer call page and the customer chat page do not use sign-in. They read only their own conversation
  (Broadcast topic `call:<id>` and the `visitor_call` function).
- `ADMIN_PIN` is also a service key in OAuth mode (pg_cron reminders, the old pages, the customer phone page for fake calls).
  The new desk sends the PIN only in PIN mode. The old pages (`crm-demo-local`) read the tables
  with the anon key. Thus they operate only when the data is open (PIN mode, or `public_read` on).
- The server does not let you make sign-in mandatory if no platform administrator is known (`SUPERADMIN_EMAILS` empty
  and `platform_admins` empty).
- If nobody can sign in after the change to OAuth mode, set PIN mode again with the PIN:
  `admin` action `platform-settings {"oauth_required": false}` with the header `x-admin-pin`.

Setup of OAuth mode:
1. In Supabase → Authentication → Providers, set Google, Azure (Microsoft) and Facebook to on. Give their client IDs and
   secrets. In Authentication → URL Configuration, add the desk address (`https://ice-propelled-inc.github.io/crm-demo/**`)
   to the redirect URLs.
2. Run `npx supabase secrets set SUPERADMIN_EMAILS=<your email>`.
3. In PIN mode, open each business → Users and set its owner.
4. Set "Sign-in is mandatory" to on. Sign in. The owners add the admins.
5. Optional: set the 2FA flag for the users, then set 2FA to on. Supabase Auth must have TOTP MFA on
   (Authentication → Multi-Factor, on by default).
6. When all users can sign in, you can set "Outsiders can read the data" to off.
7. To show fewer sign-in buttons, change `authProviders` in `docs/config.js`.

### 10.10 Transcript export

Open AI assistant → **Transcripts** (Live, business owner only). Select the days (in the time zone of the business,
default: the last 30 days). Then download all calls and chats of the period:

- **Markdown**: The file starts with the current phone prompt and chat prompt. Then it shows each conversation with its
  facts (phone, duration, outcome, handoff reason, funnel stage, collected fields, appointments) and its transcript.
  The tool calls of the AI assistant (arguments and result) are between the lines of the transcript. Put this file
  into Claude. Then find the errors of the assistant and the necessary changes to the script, the rules and the harness.
- **JSON**: The same data with all fields. The tool results are full.

Backend: The admin action `transcripts { business, from, to }` (owner). One export contains a maximum of 5000 conversations.
The table `call_tools` keeps the tool calls (migration `20261207000000_call_tools.sql`). The functions `vapi-webhook` and
`chat` write to this table. Conversations from before this migration have no tool calls in the export.
Before 15 Dec 2026 the service role had no privileges on `call_tools`, so the table stayed empty. Migration
`20261215000000_call_tools_grant.sql` corrects this.

The server masks the phone numbers. Only the first 3 digits and the last 4 digits stay. The other digits become `*`
(`+141****1234`). The masks apply to these items:
- The phone number of the conversation.
- The fields with "phone" in the name (collected fields, appointments, tool arguments).
- The numbers of 10 to 15 digits in messages and in tool results.

### 10.11 Open questions for the FAQ

Open Business data → **FAQ** (Live, business owner only). The card **Open questions** shows the customer questions
that the AI assistant did not answer. The system finds them in two ways:

- **Rules (automatic, no cost):** The backend checks each conversation one time when the card opens. It checks
  conversations that ended, and chats with no change for 2 hours. A question is open when:
  - the AI says that it does not know, cannot answer or confirm, or will check with the team;
  - the conversation goes to the administrator (handoff);
  - the customer asks the same question again.

  The rules ignore short turns, line checks ("are you there?") and requests to speak to a person.
- **AI scan (on demand):** Select the period (7, 30 or 90 days) and click **Find with AI**. The LLM (`LLM_MODEL`) reads
  the conversations, newest first, to a maximum of 60 000 characters. It returns the questions that the FAQ does not
  answer. Questions with the same meaning become one question. The model cost applies to each scan.

For each question, write the answer and click **Add to FAQ**. You can change the text of the question. The question
and the answer go into the FAQ draft. Then save the data. The save rebuilds the prompt, sends it to Vapi and closes
the questions. There is no dismiss button. If the business cannot give this information, write that as the answer
(for example "We cannot give this information by phone"). Then the AI gives this answer.

A question that is the same as an open question adds 1 to its count of conversations. A question that is the same as
a FAQ question or an answered question does not come back.

Backend: The admin actions `faq-questions { business }` (rule scan, then the open list) and `faq-scan { business, days }`
(owner). The action `data` closes the questions in `resolve_questions`. The table `faq_questions` and the column
`calls.faq_scanned_at` come from migration `20261216000000_faq_questions.sql`. The code is in `_shared/faq.ts`.

### 10.12 Quality scoring

Open **Conversations** (Live, business owner only). Select up to 30 conversations with the check boxes, or click
**Select shown**. Then click **Score quality**. The Edge Function `quality` scores each conversation and stores the
result in the table `quality_scores`. A new scoring of a conversation replaces the old result.

| Metric | How | Cost |
|---|---|---|
| AI repeats | AI sentences (4 words or more) said again, same text or at least 60 % the same words | None (rules) |
| Booking confirmation repeats | The same, for sentences with booking details (date, time, weekday, "booked", "all set"). Counted apart, because a read-back of the booking is expected. | None (rules) |
| Customer repeats | Customer questions asked again | None (rules) |
| Unanswered questions, abuse, hacking attempts, requests for a person | One LLM request (`LLM_MODEL`) for each conversation, with quotes | Model cost |
| Reply delay (calls) | Vapi `turnLatencies` (ms): average, standard deviation, p90, maximum, replies slower than expected | None |

The expected reply delay is in the agent harness: `quality.expected_latency_ms` (default 1500 ms). A business can have its
own value.
The table shows for each call the difference from the expected value (Δ expected) and from the average of the shown
calls (Δ average). The summary shows the pooled average and standard deviation of all measured replies.

`vapi-webhook` stores the reply delays in `calls.latency` at the end of each call. For older calls, the scoring reads
them from the Vapi API one time (`GET /call/{id}`, `artifact.performanceMetrics`). The transcript export contains the
delays (JSON: `latency`, `expected_latency_ms`; Markdown: the line "Reply delays, ms").

Claude skill: `.claude/skills/quality-scoring`. Give Claude a transcript export file (Markdown or JSON) and ask for
quality scores. The script `score.py` counts the repeats and the delays with the same rules as the backend. Claude
finds the other items itself. There is no backend or API cost.

Migration: `20261217000000_quality_scores.sql`.

### 10.13 Prompt version history

Open Business data → **History** (Live). All users of the business can see the history. When the data is public
(PIN mode or the switch `public_read`), everybody can see it. Each version shows the date, the reason and the prompt
text that the version made (**Prompt** → phone or chat).

- The backend keeps the 10 newest versions of each business. It also keeps the "created" version, because
  "Reset to seed files" needs it.
- A new version is made when the business data is saved, reset or rolled back. A change of the shared harness also
  makes a new version for each business whose prompt changed (reason "shared harness changed").
- Only the owner can roll back (**Restore**). The rollback saves the data of that version again, rebuilds the prompt
  and sends it to Vapi. If the shared harness or the code changed after that version, the new prompt is a little
  different from the stored text. The desk shows a warning before this rollback.
- Versions saved before this function have no prompt text.

Backend: the admin action `history { business }` returns the versions with `prompt_phone`, `prompt_chat` and `differs`
(users of the business). `restore` stays owner only. Migration: `20261218000000_prompt_history.sql`.

### 10.14 Booking from the schedule

On the Schedule, a free time shows a green box when the pointer is on it. A click opens a short form (name, phone,
service). The desk makes the booking only with **Save**.

- Live: the admin action `booking-create { business, service_id, start, doctor_id, name, phone }` (administrator or
  owner). It uses the same slot checks as the AI (`bookSlot`). A busy time gives HTTP 409 with the nearest free times.
  The booking gets the status "filled", and the "booked" notification is sent if it is on.
- Demo: the booking is made in the browser only.

### 10.15 AI summary of conversations

The owner selects conversations on the Conversations page and clicks **AI summary** (maximum 30). The backend makes
one LLM call for each conversation (2 or 3 sentences in the language of the conversation, no phone number) and keeps
the result. The summary shows in the open row of the conversation.

Backend: the `quality` function, actions `summarize { business, call_ids }` and `summaries { business }` (owner).
Table `call_summaries`, migration `20261219000000_call_summaries.sql`.

### 10.16 Mascot and app icon

A business in `desk/public/data/businesses/index.json` can have two optional pictures: `mascot` (looks over the top
edge of the business card in the sidebar) and `app_icon` (the icon in the phone simulator and in the business list).
Without them, the desk shows the usual business icon. Western Pure Breeds uses pictures from the design concept
(`desk/public/img/westernpurebreeds/`). Replace them with real photos of the kennel before production.

### 10.17 Mode menu, Overview funnel and Visits today

- Top bar: the mode chip opens a menu with the three operation modes. The owner changes the mode there (the same
  `settings` action as AI assistant → Mode). For other roles the items are disabled.
- Overview: the **Funnel** card shows how many conversations reached each script stage (`funnel_stages`, without
  `handoff`). A stage counts when the AI reported it or its fields are collected (the same rule as the Live page).
  The first stage counts for every conversation. The **{Bookings} today** card lists the bookings of today that are
  not draft or cancelled.

### 10.18 Users: Activity column

The desk sends the admin action `seen` when a signed-in user opens it, and then every 5 minutes while the tab is
visible. The backend writes `user_accounts.last_seen_at` (migration `20261220000000_user_last_seen.sql`).
`users-list` returns `last_seen_at`. In PIN mode nobody signs in, so the column shows "Not seen yet".

### 10.19 Voice card (read-only)

AI assistant → Mode shows the voice settings of the business's Vapi assistant: admin action `voice { business }`
(administrator or owner). The backend reads the assistant from the Vapi API and returns only the model, voice,
speech-to-text and timeout values (no prompt, no server URL). The values change only with
`scripts/deploy_vapi_assistant.py`.

### 10.20 Quick questions in the web chat

An FAQ item can have `"quick": true` (Business data → Knowledge base → **Quick question in the web chat**). The web
chat shows up to 4 marked questions as buttons until the visitor writes the first message; a click sends the
question. Without marked items, the chat shows the first 4 FAQ questions of 48 characters or less.
Western Pure Breeds marks: puppies available, price, visit, adoption process.

### 10.21 Catalog (Puppies)

`config.catalog` is an optional list: `{ id, name, status, breed?, sex?, colour?, birth_date?, price?, photo?, note? }`,
status `available`, `reserved`, `coming` or `sold`. `labels.catalog` is the tab name ("Puppies" for the breeder).
The tab shows only when `config.catalog` exists. The `data` action checks the names, the statuses and the ids.

- Prompt: `agentPrompt` (and `deploy_vapi_assistant.py`) adds a section with the items that are not sold, and the
  rule: offer only available items, do not hold an item.
- Photos: the admin action `photo-upload { business, type }` (owner) gives a signed upload URL in the public bucket
  `photos` (JPEG, PNG, WebP, maximum 5 MB) and the public URL. Migration `20261221000000_catalog_photos.sql`.
  Demo: no upload.
- Web chat: when an AI message names an item that has a photo and is not sold, the chat shows a photo card under
  the message (maximum 3). Calls use only text.

### 10.22 Saving states and modes

- Operation mode, availability and notifications (`saveSettings`): the desk shows the new value at once. A click
  on the current value sends nothing. Each setting has one request at a time: quick clicks send only the last
  value, after the running request, so the backend ends with the last click. While a save waits or runs, realtime
  echoes do not change that setting on the screen. An echo with an `updated_at` older than the row the desk has is
  ignored. After an error, the desk shows the value that the backend has.
- Task buttons, booking status, the 2FA switch of a user, the platform switches, end chat, takeover and the phone
  line chip: a click on the current state sends nothing, and a second click while the request runs sends nothing.
  The control shows the new value and is disabled until the answer comes.

### 10.23 Business time zone and visual effects

- "Today" and "now" on the desk (Schedule, free slots, the now line, Overview, the bookings list) use the business
  time zone (`clinic.timezone`, `lib/time.ts` `bizNow()`), not the computer clock. Booking times are business-local.
  Before this, a computer in Georgia (UTC+4) saw the whole Vancouver workday of today as past: no free-slot box.
- The 7-day chart on Overview also uses business days: `bizDate(started_at)` puts each call on the business date.
- The cursor glow (`.vm-spot`), the 3D tilt (`.vm-tilt`) and the button ripple can be turned off in Ctrl+K →
  Settings. The choice is in localStorage (`vm.fx.spot`, `vm.fx.tilt`, `vm.fx.ripple`); an effect that is off puts
  the class `vm-fx-no-<name>` on `<html>`. Hover colours stay.

### 10.24 Phone and computer layout

- The desk uses shadcn/ui patterns on Radix UI and Tailwind CSS. There are no self-made pop-up parts:
  - Side panels (the menu and the customer phone on a narrow screen): `components/layout/Sheet.tsx`, a Radix Dialog
    with the slide classes of `tw-animate-css`. Radix gives the focus trap, Esc, the scroll lock and the portal.
  - Segmented switches: Radix ToggleGroup (single). A click on the selected item changes nothing.
  - Command palette: `cmdk` in a Radix Dialog.
- Layers: page parts up to `z-45` (the incoming call banner), every Radix pop-up `z-50`. The pop-up that opens last
  is on top. Before this, the business menu (`z-60`) opened under the mobile menu panel (`z-61`) and could not be seen.
- Each grid has a base `grid-cols-1` (Tailwind 4: `minmax(0, 1fr)`). Without it, a long title or a `truncate` line
  made the column wider than a phone screen (Overview, Business data, Users).
- Checked widths: 375 (phone), 1024 and 1280 (computer).

### 10.25 Libraries in place of self-made code

- Desk: the Twilio Voice SDK and the Vapi Web SDK are npm packages (`@twilio/voice-sdk` 2.11.2, `@vapi-ai/web` 2.7.1),
  not CDN scripts. Vite makes a separate chunk for each; a chunk loads only when the softphone or a web call starts.
- Desk: Edge Function calls use `supabase.functions.invoke()`, table reads use `supabase.from()`. The PIN request on
  HTTP 401 stays. The `functionsUrl` key of `config.js` is removed: supabase-js always uses
  `<supabaseUrl>/functions/v1`.
- Functions: `_shared/twilio.ts` uses the `twilio` package: the softphone access token (`AccessToken`, `VoiceGrant`),
  the check of `X-Twilio-Signature` (`validateRequest`, over the public URL `FUNCTIONS_PUBLIC_URL`) and the REST client
  (take over, SMS). The REST client loads only when it is used.
- Function `admin`: Hono serves the request (CORS, errors). Each action is an entry of `ACTIONS` with an optional zod
  check of its body; the error texts did not change. The CORS preflight (OPTIONS) now answers 204 (before: 200).

### 10.26 More libraries in the desk

- Forms: react-hook-form with zod rules (`desk/src/lib/forms.ts`). New business, add admin, set owner, new booking,
  admin PIN, 2FA code, answer to an open question, transcript period. The submit button stays disabled until the
  data is correct, as before.
- Dates: date-fns and `TZDate` of @date-fns/tz in `desk/src/lib/time.ts` (business wall clock, day keys, day
  arithmetic, relative time) and in the transcript export. The transcript period starts in business days.
- Server reads: TanStack Query (`desk/src/lib/query.ts`) for the voice card, users, open questions, harness,
  versions, prompt preview, quality scores and summaries. A request is repeated once after a network or server
  error, never after a refusal (PIN, sign-in, bad data). The Realtime tables stay in zustand.
- Language: i18next and react-i18next (`desk/src/i18n/index.ts`). The dictionaries did not change: `{name}`
  placeholders, a placeholder without a value stays as written.
- Charts: Recharts for the 7-day chart, the funnel and the intake progress ring (`desk/src/components/charts.tsx`).
- The main desk chunk grows from about 357 KB to about 562 KB (gzip), most of it is Recharts.

### 10.27 Languages of the AI assistant

- Each business has a list of languages in its data: `languages` in `agent-config.json`. You can use English
  (`en`), Mandarin Chinese (`zh`), French (`fr`) and Russian (`ru`). All six businesses have the four languages.
  Without the list, the assistant speaks English only.
- To change the list, go to the desk: **AI assistant**, **Script and rules**, **Languages**. One language always
  stays on. When you save, the assistant in Vapi is updated.
- The prompt (phone and chat) gets one rule: reply in the language of the customer, and change the language when
  the customer changes it. The business data stays in English. The AI translates it in the replies. The ids,
  dates, times and tool arguments do not change.
- Phone, more than one language: the Deepgram nova-3 speech recognition uses `language: "multi"` (it finds the
  language of each phrase). The Vapi voice uses version 2 with `language: "auto"` (it speaks the language of each
  reply). One language: the speech recognition and the voice use that language code.
- The speech recognition of the desk (staff calls) uses the same language setting.
- The rules for unclear speech and silence do not ask the caller to speak English. The AI answers in the language
  of the conversation.
- Open questions: the check for "the AI did not know the answer" also finds French and Chinese phrases. A Chinese
  question counts when it has 8 or more Chinese characters. A repeated Chinese question is not found, because the
  check compares words and Chinese has no spaces.
- The greeting (the `greet` step of the script) stays in English. The caller can speak another language after it.
- Code: `supabase/functions/_shared/languages.ts` (backend) and `desk/src/lib/languages.ts` (desk).

### 10.28 Export and import of data files

- The desk exports and imports three kinds of JSON files. People and other AI agents can read and change them.
  - Business data (`crm-desk.business-data`): `business` (profile), `labels`, `knowledge_base`, `catalog`, `services`.
  - AI settings (`crm-desk.ai-settings`): `operation_modes`, `script`, `funnel_stages`, `rules`, `handoff`,
    `languages`, `speech_to_text`, `tools`, `prompts`, `harness` (the changes of this business to the shared
    harness; `{}` means no changes).
  - Shared harness (`crm-desk.shared-harness`): the changes to the harness defaults in code, for all businesses.
- Each file has `format`, `format_version` (now 1), `business`, `exported_at`, `about` and `rules` (short
  instructions for an agent that changes the file), and `data` with the sections.
- Import makes a draft only. The person saves the draft. The save uses the same checks, version history and Vapi
  update as a manual change (admin actions `data` and `harness`).
- The import stops when the format is wrong, when `data` has a section that the file kind does not have, or when a
  section has the wrong JSON type (list or object). Sections that are not in the file do not change. A file from
  another business gives a warning, because the ids can be different.
- Operational data is not in these files: the schedule (resources, business hours, slot rules), bookings, tasks,
  booking fields and statuses, task types and statuses, operation mode, availability and notifications.
  **Future plan:** export and import of the operational data.
- Code: `desk/src/lib/transfer.ts` and `desk/src/views/transferTools.tsx`.
