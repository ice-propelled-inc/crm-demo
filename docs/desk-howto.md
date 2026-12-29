# Desk how-to: administrator and owner

Desk: https://ice-propelled-inc.github.io/crm-demo/. The desk opens in **Live** mode. **Demo** mode is off.

## Roles

- **Administrator:** answers calls and chats, works with tasks, sets the availability.
- **Owner:** does all the administrator work. The owner also changes the business data and the AI assistant, and
  manages the users. Each business has one owner.

## Sign in

- **PIN mode** (OAuth is off): you do not sign in. The desk asks for the admin PIN one time when you make a change.
- **OAuth mode:** click **Sign in**, then select Google, Microsoft or Facebook. The owner must first add your email.
- If 2FA is on for you, scan the QR code with an authenticator app. Then type the 6-digit code.

Select the business in the **Business** menu.

## Administrator work

### Look at the overview

Open **Overview** to see the work of the virtual manager:

- **Conversations**, **Led by AI**, **Bookings made**, **Open tasks**: the totals.
- **Conversations, last 7 days**: the calls and chats of each day, AI-led and staff-led. Put the pointer on a day to
  see the numbers. Today is in bold.
- **Outcomes**: the results of the conversations.
- **Funnel**: how many conversations got to each script stage.
- **{Bookings} today**: the bookings of today, for example "Visits today" for the breeder. A past time is lighter.
- **Recent conversations** and **Next {bookings}**. Click **View all** to open the full list.
- **Show it to a customer**: start a call or the web chat on the phone, or show a QR code. With the QR code, the
  customer calls from their own phone.

The overview uses the time zone of the business for "today" and for the days of the chart.

### Set your availability

In the left panel, below your name, click **Available**, **Busy** or **Offline**. You can also do this on
**AI assistant → Mode and notifications**.

The operation mode uses this value (refer to "Operation mode and notifications"). In **Overflow** mode, the AI answers
at once when you are Busy or Offline. A handoff reaches you live only when you are Available.

### Quick and repeated clicks

- A click on the value that is already selected does nothing. This is true for the availability, the operation
  mode and the booking status.
- Availability and operation mode: the desk shows the new value at once. If you click some values quickly, the value
  that you clicked last stays. For a short time, the system can use the value that you clicked first.
- Task buttons, the booking status, the 2FA switch and the sign-in platform switches: the control is disabled until
  the desk saves the change.
- If the desk cannot save a change, it shows an error and the value that is saved.

### Answer a call or a chat

1. When **Incoming call** or **New chat** shows, click **Answer**. Click **Decline** to let the AI assistant answer.
2. If you do not answer in some seconds, the AI assistant answers.
3. **Live conversation** shows the transcript, the collected data and the suggestions.

### Take over from the AI assistant

1. Open **Live conversation**.
2. Click **Take over**. The AI stops replying.
3. In a chat, write your reply and send it.
4. To end a chat, click **End conversation**.

A handoff request shows as **Handoff from the AI assistant**. Join quickly. If nobody joins, the chat stays open
and you can join later.

### Work with tasks

1. Open **Tasks**.
2. Do the callbacks. Start with the **Overdue** tasks.
3. Change the status of each task when you start it and when you complete it.

### Look at conversations and recordings

1. Open **Conversations**.
2. Click the arrow button on a row to see the transcript.
3. Click Play to listen to a call recording. Click the download button to save it.

### Look at the schedule

Open **Schedule** to see the appointments of each day. Click a booking to see its details.

### Make a booking

1. Open **Schedule** and select the day.
2. Move the pointer over a free time. A green box "New · time" shows.
3. Click the box. A short form opens.
4. Type the name and the phone number. Select the service.
5. Click **Save**. The desk makes the booking only when you click **Save**.

If the time is not free, the desk shows an error and does not make the booking.

The schedule uses the time zone of the business (for example, Vancouver time for Western Pure Breeds), not the time
zone of your computer. A past time of today in the business time zone has no green box.

### Command palette

1. Press Ctrl+K, or click the **⌘K** button in the top bar.
2. Type a page name or a command.
3. Press Enter, or click the item.

The palette has these groups:

- **Pages**: go to a page of the desk.
- **Actions**: **Show the phone**, **Light / dark theme**, **Interface language**.
- **Settings**: **Open the schedule at a new booking** and the visual effects. The item shows **On** or **Off**.

### Visual effects

To turn off a visual effect, use the command palette: press Ctrl+K, type its name and press Enter. The **Settings**
group has three effects:
**Glow under the cursor on cards**, **3D tilt of the phone and schedule cards** and **Ripple on a button click**.
The desk keeps the choice in this browser. The colour change when the pointer is on an item always stays.

### Read the prompt history

1. Open **{Business} data → History**. The menu shows the business word, for example "Clinic data".
2. Click **Prompt** to read the phone prompt or the chat prompt of a version.

## Owner functions

### Operation mode and notifications

1. Open **AI assistant → Mode and notifications**.
2. Select the **Operation mode**: **Copilot** (staff-led), **Overflow** (availability-based) or **Autonomous** (AI-led).
3. Set the **Notifications** for the customers.

How the modes work:

| Mode | Who answers a new call or chat first | If the administrator does not answer |
|---|---|---|
| **Copilot** | The administrator, always. The AI shows the collected data and suggestions. | The AI takes a message and creates a callback task. The AI does not book. |
| **Overflow** (default) | The administrator, if **Available**. The AI, at once, if **Busy** or **Offline**. | The AI answers and can book. |
| **Autonomous** | The AI, at once. The administrator can watch **Live conversation**. | — |

By default, a call rings the administrator for 5 seconds, and a chat waits 30 seconds for the administrator.

You can also change the mode in the top bar: click the mode chip (for example **Overflow**) and select a mode.
Only the owner can change the mode. Other users see the menu, but its items are disabled.

The **Voice** card on the same page shows the voice settings in Vapi: model, voice, speech to text and the timeouts.
The card is read-only. To change the model, the voice and the pauses, open **AI assistant → Agent harness**.

When the AI sends a conversation to a person (handoff), only an **Available** administrator gets it live.
If the administrator is **Busy** or **Offline**, the system creates a callback task.

### Business data

1. Open **{Business} data**.
2. Change the profile and hours, the services or the knowledge base.
3. Click **Save data**. The system updates the AI assistant.

To discard the changes, click **Discard**. To go back to the first data, click **Reset to seed files**.

Quick questions in the web chat: open a question on the **Knowledge base** tab and turn on **Quick question in the
web chat**. The chat shows up to 4 marked questions as buttons until the customer writes the first message. If no
question is marked, the chat shows the first 4 short questions.

### Puppies catalog

The breeder has the **Puppies** tab in **Kennel data**.

1. Click **Add**. Type the name, and if necessary the breed, sex, colour, date of birth and price.
2. Select the status: **Available**, **Reserved**, **Coming soon** or **Sold**.
3. Click **Upload photo** to add a photo (JPEG, PNG or WebP, maximum 5 MB, Live only).
4. Click **Done**, then **Save data**. The system updates the AI assistant.

The AI assistant knows all items that are not sold. It offers only **Available** items and does not hold an item for
a customer. In the web chat, when the AI names an item that has a photo, the chat shows the photo. In calls, the AI
uses only text.

### Open questions for the FAQ

1. Open **{Business} data → Knowledge base**.
2. Read the list **Open questions**. The system adds the questions automatically.
3. To find more questions, select a period and click **Find with AI**. Each scan has a model cost.
4. Write an answer for each question. If you cannot give this information, write that as the answer.
5. Click **Add to FAQ**.
6. Click **Save data**. The system updates the AI assistant and closes the questions.

### Script and rules

1. Open **AI assistant → Script and rules**.
2. Change the script steps or the rules.
3. Click **Prompt preview** to read the prompt before you save.

### Languages

1. Open **AI assistant → Script and rules → Languages**.
2. Set the switch on for each language the AI assistant must speak: English, Mandarin Chinese, French, Russian.
   One language always stays on.
3. Save the data. The AI assistant replies in the language of the customer, on the phone and in the chat.

### Model, voice and conversation pace of one business

1. Open **AI assistant → Agent harness → Only for {Business}**.
2. Turn on **own** for the setting. The settings are the model and the temperature (phone and chat), the voice, the speech
   style and the conversation pace.
3. Change the value. For the phone model, select the provider and then the model. If the name is not in the list, select
   **Other** and type it. A new provider clears the model. The phone voice operates in the same way: a new voice provider
   clears the voice and the voice model.
4. Click **Save data**.
5. Read the message. A red message means that the data is saved, but Vapi refused the settings. The phone assistant
   still works with the old settings. Correct the value and save again.

A setting without an own value uses the default value from **Shared by all businesses**. An own list of silence reactions
replaces the full default list. The general rules are the same for all businesses.

### Export and import of data files

You can save three kinds of data as JSON files. A person or another AI agent can read and change the file. Then you
import it again.

| File | Where | Contents |
|---|---|---|
| {Business} data | **{Business} data** | Profile, labels, knowledge base, catalog, services |
| AI settings | **AI assistant → Script and rules**, or **Agent harness** for one business | Operation modes, script, funnel stages, rules, handoff, languages, speech to text, tools, prompts, business harness |
| Shared harness | **AI assistant → Agent harness → Shared** (platform administrator, Live only) | Changes to the default harness for all businesses |

To export:

1. Open the page.
2. Click **Export**. The desk downloads the file. Unsaved changes are in the file.

To import:

1. Open the page.
2. Click **Import** and select the file. Only the owner (or the platform administrator for the shared harness) sees
   this button.
3. Read the changes. The desk shows them as unsaved changes.
4. Click **Save**, or click **Discard** to stop. The save makes a version in the history, the same as a manual change.

The import stops with an error if the file is of a different kind, or if it has a section that the file kind does not
have. A section that is not in the file stays as it is. The schedule, bookings and tasks are not in these files.

### Prompt rollback

1. Open **{Business} data → History**.
2. Click **Restore** on the version. Read the warning if it shows.

The system keeps the 10 newest versions.

### Quality scoring

1. Open **Conversations**.
2. Select a maximum of 30 conversations, or click **Select shown**.
3. Click **Score quality**. Each conversation has a model cost.
4. Read the summary and the table. Click the arrow button on a row to see the quotes.

### AI summary

1. Open **Conversations**.
2. Select a maximum of 30 conversations, or click **Select shown**.
3. Click **AI summary**. Each conversation has a model cost.
4. Click the arrow button on a row. The summary is above the recordings and the transcript.

A new summary replaces the old summary of the same conversation.

The expected reply delay is in **AI assistant → Agent harness** (default: 1500 ms). The owner can set a value for
the business. Only a platform administrator can change the default value.

### Transcript export

1. Open **AI assistant → Transcripts**.
2. Select the days.
3. Download the Markdown file or the JSON file. The phone numbers are masked.

### Quality scoring with Claude (no cost)

1. Download the Markdown or JSON file (refer to "Transcript export").
2. Give the file to Claude Code in this project. Ask: "Score the quality of this export".

The skill `.claude/skills/quality-scoring` must be on the computer. It is not in the repository.

### Users

1. Open **Users**.
2. To add an administrator, type the email and click **Add**.
3. To remove a user, click the remove button on the row.
4. Turn on 2FA for a user if necessary. This works only when 2FA is on for the platform.

The **Activity** column shows when the user last used the desk: **Active now** (in the last 5 minutes), the time
of the last activity, or **Not seen yet**. The desk records the time only for users who sign in (OAuth).

Details: [demo-process.md](demo-process.md).
