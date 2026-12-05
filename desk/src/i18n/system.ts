/* Service lines in a transcript ("Call ended", "Task created: callback"...) are stored in English, like the rest of
 * the conversation data. The interface shows them in its own language; a line without a rule stays as written. */
import type { Lang } from '@/lib/time';
import { translateData, translateDynamic } from './index';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const decap = (s: string) => (/\s/.test(s.trim()) || s.length < 2 ? s.charAt(0).toLowerCase() + s.slice(1) : s.toLowerCase());
/** A business label ("Administrator", "the dispatcher") in Russian, capitalized. */
const who = (s: string) => translateData('ru', cap(s.trim()));
const AVAIL: Record<string, string> = { Available: 'на месте', Busy: 'занят', Offline: 'не в сети' };
const aiAnswered = (s: string) => (s === 'replies' ? 'ИИ-ассистент отвечает в чате' : 'ИИ-ассистент сразу ответил');
const copilot = (s?: string) => (s ? ' (копилот: ИИ принимает сообщение)' : '');

type Rule = [RegExp, (...m: string[]) => string];

const RU: Rule[] = [
  [/^Call ended$/, () => 'Звонок завершён'],
  [/^Chat ended$/, () => 'Чат завершён'],
  [/^Scenario stopped$/, () => 'Сценарий остановлен'],
  [/^The administrator ended the chat$/, () => 'Администратор завершил чат'],
  [/^Inviting the administrator to the chat$/, () => 'Приглашаем администратора в чат'],
  [/^Waiting (\d+) s for the administrator$/, (_, n) => `Ждём администратора ${n} с`],
  [/^Autonomous mode: the AI assistant (replies|answered at once)$/, (_, a) => `Автономный режим: ${aiAnswered(a)}`],
  [/^(.+) is (Available|Busy|Offline): the AI assistant (replies|answered at once)$/,
    (_, w, s, a) => `${who(w)} — ${AVAIL[s]}: ${aiAnswered(a)}`],
  [/^(.+) is (Available|Busy|Offline): no live (invite|transfer)$/,
    (_, w, s, k) => `${who(w)} — ${AVAIL[s]}: ${k === 'invite' ? 'приглашение в чат' : 'перевод звонка'} недоступен`],
  [/^No answer in (\d+) s, the AI assistant answered( \(Copilot: it takes a message\))?$/,
    (_, n, c) => `Никто не ответил за ${n} с — ответил ИИ-ассистент${copilot(c)}`],
  [/^No reply in (\d+) s, the AI assistant replied( \(Copilot: it takes a message\))?$/,
    (_, n, c) => `Нет ответа ${n} с — ответил ИИ-ассистент${copilot(c)}`],
  [/^AI assistant asks for a handoff: (.+)$/, (_, r) => `ИИ-ассистент просит передать разговор: ${translateData('ru', r)}`],
  [/^(.+) answered\. The AI assistant is listening and transcribing\.$/, (_, w) => `${who(w)} ответил. ИИ-ассистент слушает и ведёт расшифровку.`],
  [/^Transferring the call to the (.+)$/, (_, w) => `Перевод звонка: ${who(w)}`],
  [/^(.+) joined\. Collected data and transcript are on this page\.$/, (_, w) => `${who(w)} подключился. Собранные данные и расшифровка — на этой странице.`],
  [/^The (.+) did not pick up$/, (_, w) => `${who(w)} не ответил`],
  [/^(.+) took over the chat\. The AI assistant stopped replying; the scenario stops here\.$/,
    (_, w) => `${who(w)} подключился к чату. ИИ-ассистент больше не отвечает, сценарий остановлен.`],
  [/^(.+) took over the call\. The AI assistant keeps intake and suggestions; the scenario stops here\.$/,
    (_, w) => `${who(w)} взял звонок. ИИ-ассистент продолжает анкету и подсказки, сценарий остановлен.`],
  [/^Task created: (.+)$/, (_, k) => `Создана задача: ${decap(translateData('ru', cap(k)))}`],
  [/^(SMS|EMAIL) (\w+) message sent \(simulated\)$/,
    (_, ch, ev) => `${ch}: уведомление «${decap(translateDynamic('ru', `event.${ev}`, ev))}» отправлено (имитация)`],
  [/^Doctor assigned automatically: (.+)$/, (_, d) => `Врач назначен автоматически: ${d}`],
];

export function translateSystem(lang: Lang, text: string) {
  if (lang !== 'ru' || !text) return text;
  for (const [re, fn] of RU) {
    const m = text.match(re);
    if (m) return fn(...m);
  }
  return text;
}
