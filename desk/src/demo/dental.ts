/* Built-in dental clinic scenarios (crm-demo replay.js SCENARIOS). The assistant and the caller speak English. */
import { useApp, schedCtx } from '@/store/app';
import { doctorById, doctorsFor, firstFree, serviceById, type SchedCtx } from '@/lib/schedule';
import { localIso, speech } from '@/lib/time';
import type { ReplayScenario } from '@/types';
import { at, planSlotSelection, type Ctx } from './replay';

export const DENTAL_SCENARIOS: ReplayScenario[] = [
  { id: 'uc1', label: 'UC1 · AI books a check-up', label_ru: 'UC1 · ИИ записывает на осмотр', needs: { operation_mode: 'overflow', admin_availability: 'available' }, steps: [] },
  { id: 'uc2', label: 'UC2 · Administrator answers', label_ru: 'UC2 · Отвечает администратор', needs: { operation_mode: 'overflow', admin_availability: 'available' }, steps: [] },
  { id: 'uc3', label: 'UC3 · Urgent handoff', label_ru: 'UC3 · Срочная передача', needs: { operation_mode: 'overflow', admin_availability: 'available' }, steps: [] },
  { id: 'uc3noanswer', label: 'UC3 · Urgent, no pickup', label_ru: 'UC3 · Срочно, никто не ответил', needs: { operation_mode: 'overflow', admin_availability: 'available' }, steps: [] },
  { id: 'cdcp', label: 'CDCP insurance', label_ru: 'Страховка CDCP', needs: { operation_mode: 'autonomous', admin_availability: 'available' }, steps: [] },
  { id: 'busy', label: 'Busy · AI at once', label_ru: 'Занят · ИИ сразу', needs: { operation_mode: 'overflow', admin_availability: 'busy' }, steps: [] },
  { id: 'copilot', label: 'Copilot · message', label_ru: 'Копилот · сообщение', needs: { operation_mode: 'copilot', admin_availability: 'available' }, steps: [] },
  { id: 'chat', label: 'Chat booking', label_ru: 'Запись в чате', channel: 'chat', needs: { operation_mode: 'overflow', admin_availability: 'available' }, steps: [] },
];

const sc = () => schedCtx() as SchedCtx;
const cfg = () => useApp.getState().config!;
const scriptSay = (id: string) => cfg().script.find(s => s.step === id)?.say || '';
const faq = (q: string) => cfg().knowledge_base.faq.find(f => f.q.toLowerCase().includes(q))?.a || '';
const confirmLine = (sent: boolean) => (sent ? ' You will get a confirmation message shortly.' : '');

const SCENARIOS: Record<string, (c: Ctx) => Promise<void>> = {
  // UC1: the administrator does not answer; the AI books. Private insurance -> coverage check task.
  async uc1(c) {
    const doc = doctorById(sc(), 'dr_carter')!;
    const svc = serviceById(sc(), 'checkup_cleaning')!;
    const phone = '+1 416 555 0142';
    const plan = planSlotSelection(doc, svc.duration_min);
    const chosen = plan.alternatives[1];

    await c.open(phone);
    c.state('greeting', 'greet');
    await c.say('ai', scriptSay('greet'));
    await c.say('caller', "Hi, I'd like to book a teeth cleaning, please.");
    c.state('intent', 'ask_intent');
    await c.say('ai', 'Sure, I can help with that. Is it a regular check-up, or do you have any discomfort?');
    c.state('service', 'ask_complaint');
    await c.say('caller', 'Just a regular check-up, no pain.');
    c.state('service', 'match_service', { complaint: 'Regular check-up, no pain', service: svc.id });
    await c.say('ai', `A check-up and cleaning takes about ${svc.duration_min} minutes and costs ${svc.price_min} to ${svc.price_max} dollars. Do you have a preferred doctor, or is any available doctor fine?`);
    c.state('service', 'ask_doctor');
    await c.say('caller', 'Dr. Carter, if possible.');
    c.state('patient_details', 'ask_name', { doctor: doc.id });
    await c.say('ai', 'Of course. May I have your full name, please?');
    await c.say('caller', 'Anna Baxter.');
    c.state('patient_details', 'confirm_phone', { name: 'Anna Baxter' });
    await c.say('ai', `Thank you, Anna. Is ${phone} the best number to reach you?`);
    await c.say('caller', "Yes, that's right.");
    c.state('patient_details', 'ask_patient_type', { phone });
    await c.say('ai', 'Have you visited our clinic before?');
    await c.say('caller', "No, it's my first time.");
    c.state('patient_details', 'ask_insurance', { patient_type: 'new' });
    await c.say('ai', scriptSay('ask_insurance'));
    await c.say('caller', 'Yes, through work. It is Manulife.');
    c.state('patient_details', 'ask_private_plan', { insurance_type: 'private', insurance_company: 'Manulife' });
    await c.say('ai', scriptSay('ask_private_plan'));
    await c.say('caller', "I'll bring the card.");
    await c.say('ai', 'Great. Our staff will check your coverage with Manulife before the visit and tell you about any cost you need to pay before we start.');
    c.state('slot_selection', 'ask_day');
    await c.say('ai', scriptSay('ask_day'));
    await c.say('caller', `${speech.weekday(plan.day)} would be best.`);
    c.state('slot_selection', 'propose_time');
    await c.say('ai', `Dr. Carter is available on ${speech.date(plan.day)} at ${speech.time(plan.first)}. Does that work for you?`);
    await c.say('caller', "Hmm, that time doesn't work for me, sorry.");
    const [a1, a2, a3] = plan.alternatives;
    await c.say('ai', `No problem. I can offer three options: ${at(a1)}; ${at(a2)}; or ${at(a3)}. Which one do you prefer?`);
    await c.say('caller', `The second one, ${speech.weekday(chosen.d)} at ${speech.time(chosen.m)}.`);
    c.state('confirmation', 'confirm', { datetime: localIso(chosen.d, chosen.m) });
    const sent = c.book(doc.id, chosen.d, chosen.m, svc.duration_min);
    await c.say('ai', `Great. I've booked a check-up and cleaning with Dr. Carter on ${at(chosen)} for Anna Baxter.${confirmLine(sent)}`);
    c.state('closing', 'close');
    await c.say('ai', scriptSay('close'));
    await c.say('caller', 'Thank you, bye!');
    await c.end('booked');
  },

  // UC2: the administrator answers; the AI listens, fills the intake and shows suggestions.
  async uc2(c) {
    const svc = serviceById(sc(), 'filling')!;
    const phone = '+1 647 555 0198';
    const doc = doctorsFor(sc(), svc.speciality)[0];

    await c.open(phone, true);
    c.state('greeting', 'greet');
    await c.say('admin', `${cfg().clinic.name}, front desk. How can I help you?`);
    await c.say('caller', 'Hi, a filling fell out yesterday and I want to get it fixed.');
    c.state('service', 'ask_complaint', { complaint: 'Lost filling' });
    await c.say('admin', 'Sorry to hear that. Are you in any pain?');
    await c.say('caller', "No, it's just a bit sensitive. Is there parking at the clinic?");
    c.state('service', 'match_service', { complaint: 'Lost filling, slight sensitivity, no pain', service: svc.id }, { suggestions: { kb_answer: faq('parking') } });
    await c.say('admin', 'Yes, free parking behind the building. Do you have a preferred doctor?');
    await c.say('caller', 'No, anyone is fine.');
    c.state('service', 'ask_doctor', {}, { suggestions: { kb_answer: '' } });
    await c.say('admin', 'Can I have your full name, please?');
    await c.say('caller', 'Michael Brown.');
    c.state('patient_details', 'ask_name', { name: 'Michael Brown' });
    await c.say('admin', 'Is this number the best one to reach you?');
    await c.say('caller', 'Yes.');
    c.state('patient_details', 'confirm_phone', { phone });
    await c.say('admin', 'Have you been with us before?');
    await c.say('caller', 'Yes, last year.');
    c.state('patient_details', 'ask_patient_type', { patient_type: 'returning' });
    await c.say('admin', 'Do you have a dental plan through work?');
    await c.say('caller', 'Yes, Canada Life, member ID 4482-119.');
    c.state('patient_details', 'ask_private_plan', { insurance_type: 'private', insurance_company: 'Canada Life', insurance_member_id: '4482-119' });
    await c.say('admin', 'Thanks. Would you like the nearest available day?');
    await c.say('caller', 'The nearest, please.');
    c.state('slot_selection', 'ask_day');
    const slot = firstFree(sc(), doc, 1, svc.duration_min)!;
    await c.wait(1500);
    await c.say('admin', `We have ${at(slot)}. Does that work?`);
    await c.say('caller', 'Perfect.');
    c.state('confirmation', 'confirm', { datetime: localIso(slot.d, slot.m), doctor: doc.id });
    const sent = c.book(doc.id, slot.d, slot.m, svc.duration_min);
    c.system(`Doctor assigned automatically: ${doc.name}`);
    await c.say('admin', `You're booked for a filling on ${at(slot)}. We'll check your Canada Life coverage before the visit.${confirmLine(sent)}`);
    c.state('closing', 'close');
    await c.say('caller', 'Thanks, bye.');
    await c.end('booked');
  },

  // UC3: urgent case, the AI hands the call over and the administrator picks up.
  async uc3(c) { await urgentHandoff(c, true); },

  // UC3 variant: the administrator does not pick up -> urgent callback task.
  async uc3noanswer(c) { await urgentHandoff(c, false); },

  // CDCP: the AI asks about a private plan first, never confirms coverage, books; coverage check task.
  async cdcp(c) {
    const svc = serviceById(sc(), 'checkup_cleaning')!;
    const doc = doctorsFor(sc(), svc.speciality)[1] || doctorsFor(sc(), svc.speciality)[0];
    const phone = '+1 289 555 0163';
    await c.open(phone);
    c.state('greeting', 'greet');
    await c.say('ai', scriptSay('greet'));
    await c.say('caller', 'Hello. Do you take the Canadian Dental Care Plan? I need a check-up.');
    c.state('intent', 'ask_intent', { complaint: 'Check-up', service: svc.id }, { suggestions: { kb_answer: faq('cdcp') } });
    await c.say('ai', faq('cdcp'));
    await c.say('caller', "No, I don't have any other dental plan. Only CDCP.");
    c.state('patient_details', 'ask_cdcp', { insurance_type: 'cdcp' });
    await c.say('ai', 'Thank you. May I have your full name, please?');
    await c.say('caller', 'Margaret Singh.');
    c.state('patient_details', 'confirm_phone', { name: 'Margaret Singh' });
    await c.say('ai', `Is ${phone} the best number to reach you?`);
    await c.say('caller', 'Yes it is.');
    c.state('patient_details', 'ask_patient_type', { phone });
    await c.say('ai', 'Have you visited our clinic before?');
    await c.say('caller', 'No, never.');
    c.state('patient_details', 'ask_cdcp', { patient_type: 'new' });
    await c.say('ai', scriptSay('ask_cdcp'));
    await c.say('caller', 'Yes, my member ID is C-5520-9931.');
    c.state('patient_details', 'ask_cdcp', { insurance_member_id: 'C-5520-9931' });
    await c.say('caller', 'Will CDCP cover all of it?');
    await c.say('ai', "I can't confirm coverage myself. Our staff will check your eligibility and co-payment with Sun Life before treatment and tell you about any cost first.");
    c.state('slot_selection', 'ask_day');
    const slot = firstFree(sc(), doc, 1, svc.duration_min)!;
    await c.say('ai', `The nearest time is ${at(slot)} with ${doc.name}. Does that work?`);
    await c.say('caller', 'Yes, thank you.');
    c.state('confirmation', 'confirm', { datetime: localIso(slot.d, slot.m), doctor: doc.id });
    const sent = c.book(doc.id, slot.d, slot.m, svc.duration_min);
    await c.say('ai', `You're booked for a check-up on ${at(slot)}. Please bring your CDCP member card and a photo ID.${confirmLine(sent)}`);
    c.state('closing', 'close');
    await c.say('caller', 'Thank you.');
    await c.end('booked');
  },

  // Overflow + Busy: the AI answers at once; a request for a person becomes a callback task.
  async busy(c) {
    const phone = '+1 905 555 0184';
    await c.open(phone);
    c.state('greeting', 'greet');
    await c.say('ai', scriptSay('greet'));
    await c.say('caller', 'Hi, can I speak to someone at the front desk about my bill?');
    c.state('handoff', 'ask_intent', { complaint: 'Question about a bill' }, { handoff_reason: 'human_requested' });
    c.askHandoff('human_requested');
    await c.say('ai', 'Of course. May I have your name and the best number to call you back?');
    await c.say('caller', `Laura Chen, and ${phone} is fine.`);
    c.state('handoff', 'confirm_phone', { name: 'Laura Chen', phone });
    await c.handoff(false);
    await c.say('caller', 'Okay, thanks.');
    await c.end('callback');
  },

  // Copilot: nobody answers; the AI only takes a message (no booking): Draft + callback task.
  async copilot(c) {
    const phone = '+1 416 555 0177';
    const svc = serviceById(sc(), 'whitening')!;
    await c.open(phone);
    c.state('greeting', 'greet');
    await c.say('ai', `Hello, thank you for calling ${cfg().clinic.name}. Our team is busy right now. I can take a message and we will call you back. How can we help?`);
    await c.say('caller', "I'd like to book a teeth whitening.");
    c.state('service', 'match_service', { complaint: 'Wants teeth whitening', service: svc.id });
    await c.say('ai', 'Sure. May I have your full name?');
    await c.say('caller', 'Peter Novak.');
    c.state('patient_details', 'confirm_phone', { name: 'Peter Novak' });
    await c.say('ai', `Thank you, Peter. Is ${phone} the best number to reach you?`);
    await c.say('caller', 'Yes.');
    c.state('closing', 'close', { phone });
    c.saveDraft();
    c.task('callback', 'Wants to book teeth whitening');
    await c.say('ai', 'I have saved your request. Our administrator will call you back to book a time. Have a great day!');
    await c.end('message');
  },

  // Web chat: the administrator does not reply within the chat timeout; the AI books in the chat.
  async chat(c) {
    const doc = doctorById(sc(), 'dr_chen') || sc().schedule.doctors[0];
    const svc = serviceById(sc(), 'extraction') || cfg().services[0];
    const phone = '+1 437 555 0109';
    await c.open(null);
    c.state('greeting', 'greet');
    await c.say('caller', 'Hi! Can I book an appointment here?');
    await c.say('ai', `Hello, this is the ${cfg().clinic.name} assistant. Yes, I can book it for you. What is the reason for your visit?`);
    await c.say('caller', 'My dentist said I need a tooth pulled.');
    c.state('service', 'match_service', { complaint: 'Needs a tooth extraction (referred)', service: svc.id });
    await c.say('ai', `A ${svc.name.toLowerCase()} takes about ${svc.duration_min} minutes and costs ${svc.price_min}–${svc.price_max} ${cfg().clinic.currency}. ${doc.name} does it. May I have your full name?`);
    await c.say('caller', 'Sofia Ramirez');
    c.state('patient_details', 'confirm_phone', { name: 'Sofia Ramirez', doctor: doc.id });
    await c.say('ai', cfg().script.find(s => s.step === 'confirm_phone')?.chat_say || 'What is the best phone number to reach you?');
    await c.say('caller', phone);
    c.state('patient_details', 'ask_patient_type', { phone });
    await c.say('ai', 'Thanks! Have you visited our clinic before?');
    await c.say('caller', 'No');
    c.state('patient_details', 'ask_insurance', { patient_type: 'new' });
    await c.say('ai', scriptSay('ask_insurance'));
    await c.say('caller', 'No insurance');
    c.state('patient_details', 'ask_cdcp', { insurance_type: 'none' });
    await c.say('ai', scriptSay('ask_cdcp'));
    await c.say('caller', 'No, not that either.');
    c.state('slot_selection', 'ask_day');
    const slot = firstFree(sc(), doc, 1, svc.duration_min)!;
    await c.say('ai', `The nearest time with ${doc.name} is ${at(slot)}. Does that work?`);
    await c.say('caller', 'Yes perfect');
    c.state('confirmation', 'confirm', { datetime: localIso(slot.d, slot.m) });
    const sent = c.book(doc.id, slot.d, slot.m, svc.duration_min);
    await c.say('ai', `Done! You're booked for ${at(slot)} with ${doc.name}.${confirmLine(sent)} Anything else?`);
    c.state('closing', 'close');
    await c.say('caller', 'No thanks!');
    await c.end('booked');
  },
};

async function urgentHandoff(c: Ctx, adminAnswers: boolean) {
  const svc = serviceById(sc(), 'emergency')!;
  const doc = doctorsFor(sc(), svc.speciality)[0];
  const phone = '+1 905 555 0117';
  const reason = 'urgent_case';

  await c.open(phone);
  c.state('greeting', 'greet');
  await c.say('ai', scriptSay('greet'));
  await c.say('caller', 'Hi, I have a really bad toothache and my cheek is swelling up.');
  c.state('handoff', 'ask_name', { complaint: 'Severe toothache, swollen cheek', service: svc.id }, { handoff_reason: reason });
  c.askHandoff(reason);
  await c.say('ai', "I'm sorry you're in pain. I'll connect you with our administrator right away. May I have your name first?");
  await c.say('caller', 'David Wilson.');
  c.state('handoff', 'confirm_phone', { name: 'David Wilson' });
  await c.say('ai', `Thank you, David. Is ${phone} the best number to reach you?`);
  await c.say('caller', 'Yes.');
  c.state('handoff', 'confirm_phone', { phone });
  await c.say('ai', cfg().handoff.say_before_transfer);

  if (!await c.handoff(adminAnswers, 'Handoff from the AI assistant · urgent case')) {
    await c.say('caller', 'Okay, please call me soon.');
    await c.end('callback');
    return;
  }
  await c.say('admin', "Hi David, this is the front desk. I see you have a bad toothache with swelling. Let's get you in as soon as possible.");
  const slot = firstFree(sc(), doc, 0, svc.duration_min) || firstFree(sc(), doc, 1, svc.duration_min)!;
  c.state('slot_selection', 'propose_time', { patient_type: 'returning' });
  await c.say('caller', "Thank you. I've been to your clinic before.");
  await c.say('admin', `${doc.name} can see you on ${at(slot)}. Can you make it?`);
  await c.say('caller', 'Yes, I will be there.');
  c.state('confirmation', 'confirm', { datetime: localIso(slot.d, slot.m), doctor: doc.id });
  c.book(doc.id, slot.d, slot.m, svc.duration_min);
  await c.say('admin', 'You are booked for an emergency visit. If the swelling gets worse, please go to the nearest emergency room.');
  c.state('closing', 'close');
  await c.say('caller', 'Thanks a lot.');
  await c.end('handoff');
}

export async function runDental(id: string, c: Ctx) {
  const fn = SCENARIOS[id];
  if (!fn) throw new Error(`Unknown scenario ${id}`);
  await fn(c);
}
