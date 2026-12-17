/* Customer side of the web chat (the chat Edge Function; the AI or the administrator replies). */
import { useState } from 'react';
import { MessageSquarePlus, SendHorizontal, ShieldAlert, X } from 'lucide-react';
import { useApp } from '@/store/app';
import { useChat, WebChat } from '@/sim/chat';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/cn';
import { Badge, Button } from '@/components/ui';
import { BizIcon } from '@/components/BizIcon';
import { DemoNotice } from './CallScreen';
import { Bubble, Dots, useAutoScroll } from './parts';
import { CATALOG_TONE, useAge } from '@/views/Catalog';
import type { CatalogItem } from '@/types';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Catalog items with a photo that an AI message names (whole word); sold items are left out. */
function mentioned(text: string, items: CatalogItem[]) {
  return items.filter(x => x.photo && x.name.trim() && x.status !== 'sold' && new RegExp(`(^|[^\\p{L}])${esc(x.name.trim())}($|[^\\p{L}])`, 'iu').test(text)).slice(0, 3);
}

function PhotoCards({ items }: { items: CatalogItem[] }) {
  const { t } = useI18n();
  const age = useAge();
  return (
    <div className="flex gap-2 overflow-x-auto pb-1">
      {items.map(x => (
        <figure key={x.id} className="w-36 shrink-0 overflow-hidden rounded-xl border border-line bg-surface shadow-card">
          <img src={x.photo} alt={x.name} loading="lazy" className="aspect-[4/3] w-full object-cover" />
          <figcaption className="grid grid-cols-1 gap-0.5 p-2">
            <span className="truncate text-[12.5px] font-semibold text-fg">{x.name}</span>
            <span className="truncate text-[11px] text-muted">{[x.sex && t(`catalog.sex.${x.sex}`), age(x.birth_date)].filter(Boolean).join(' · ')}</span>
            <Badge tone={CATALOG_TONE[x.status]} className="mt-0.5 w-fit text-[10.5px]">{t(`catalog.status.${x.status}`)}</Badge>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

export function ChatScreen({ standalone }: { standalone?: boolean }) {
  const { t, td } = useI18n();
  const mode = useApp(s => s.mode);
  const business = useApp(s => s.business);
  const config = useApp(s => s.config);
  const chat = useChat();
  const [text, setText] = useState('');
  const listRef = useAutoScroll<HTMLDivElement>(chat.messages.length + (chat.busy ? 1 : 0));

  if (mode !== 'live') return <DemoNotice standalone={standalone} />;
  if (!business || !config) return null;

  const ended = chat.mode === 'ended';
  const statusText = chat.mode ? t(`chat.status.${chat.mode}` as 'chat.status.ai') : t('chat.online');
  const send = async (q?: string) => {
    const v = q ?? text;
    if (!v.trim()) return;
    if (!q) setText('');
    if (!(await WebChat.send(v)) && !q) setText(v);
  };
  // Quick replies: up to 4 FAQ questions that the owner marked (Business data → FAQ), else the first 4 short ones.
  // They show until the visitor writes the first message.
  const faq = config.knowledge_base.faq.filter(f => f.q);
  const marked = faq.filter(f => f.quick);
  const quick = chat.messages.some(m => m.speaker === 'caller') ? []
    : (marked.length ? marked : faq.filter(f => f.q.length <= 48)).slice(0, 4).map(f => td(f.q));
  // The visitor waits for a reply: after their own message, until the AI or the team answers.
  const last = chat.messages[chat.messages.length - 1];
  const waiting = !ended && (chat.busy || (last?.speaker === 'caller' && chat.mode !== 'ringing'));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Header */}
      <div className="flex items-center gap-2.5 border-b border-line px-4 py-2.5">
        <BizIcon id={business.id} icon={business.icon} image={business.app_icon} size={34} className="rounded-full" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13.5px] font-semibold text-fg">{config.clinic.name}</div>
          <div className={cn('flex items-center gap-1 truncate text-[11px]', ended ? 'text-muted' : 'text-emerald-600 dark:text-emerald-400')}>
            {!ended && <span className="size-1.5 rounded-full bg-current" />}{statusText}
          </div>
        </div>
        {chat.callId && !ended && (
          <Button variant="ghost" size="xs" onClick={() => WebChat.end()} title={t('chat.end')}><X />{t('chat.end')}</Button>
        )}
      </div>

      {/* Messages */}
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {chat.messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center">
            <span className="grid grid-cols-1 size-12 place-items-center rounded-2xl bg-teal-500/12 text-teal-600 dark:text-teal-300"><MessageSquarePlus className="size-6" /></span>
            <p className="text-[13px] text-fg-2">{t('chat.start')}</p>
            <p className="flex items-start gap-1.5 text-left text-[11px] leading-relaxed text-muted"><ShieldAlert className="mt-px size-3.5 shrink-0" />{t('chat.testData')}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {chat.messages.map((m, i) => {
              const pics = m.speaker === 'ai' && config.catalog?.length ? mentioned(m.text, config.catalog) : [];
              return (
                <div key={m.id ?? i} className="contents">
                  <Bubble m={m} mine={m.speaker === 'caller'} who={m.speaker === 'ai' ? t('chat.who.ai') : m.speaker === 'admin' ? t('chat.who.admin') : undefined} />
                  {pics.length > 0 && <PhotoCards items={pics} />}
                </div>
              );
            })}
            {waiting && <div className="w-fit rounded-[18px] rounded-bl-md bg-indigo/14 px-3 py-2.5 text-muted"><Dots /></div>}
          </div>
        )}
      </div>

      {/* Composer */}
      {ended ? (
        <div className="flex flex-col items-center gap-2 border-t border-line px-4 py-3">
          <span className="text-xs text-muted">{t('chat.status.ended')}</span>
          <Button size="sm" variant="primary" onClick={() => WebChat.reset()}><MessageSquarePlus />{t('chat.new')}</Button>
        </div>
      ) : (
        <div className="border-t border-line">
        {quick.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-3 pt-2.5" aria-label={t('chat.quick')}>
            {quick.map(q => (
              <button key={q} type="button" disabled={chat.busy} onClick={() => send(q)}
                className="rounded-full border border-teal-500/40 bg-teal-500/8 px-3 py-1.5 text-left text-[12px] leading-tight font-medium text-teal-800 transition hover:bg-teal-500/15 disabled:opacity-50 dark:text-teal-200">
                {q}
              </button>
            ))}
          </div>
        )}
        <form
          className="flex items-end gap-2 px-3 py-2.5"
          onSubmit={e => { e.preventDefault(); send(); }}
        >
          <textarea
            value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
            rows={1}
            placeholder={t('chat.placeholder')}
            className="max-h-28 min-h-10 flex-1 resize-none rounded-2xl border border-line bg-surface-2 px-3.5 py-2.5 text-[13.5px] leading-snug text-fg outline-none placeholder:text-muted/80 focus:border-teal-500/60"
          />
          <button
            type="submit"
            disabled={!text.trim() || chat.busy}
            aria-label={t('common.send')}
            className="grid grid-cols-1 size-10 shrink-0 place-items-center rounded-full bg-teal-600 text-white shadow-md transition hover:bg-teal-500 active:scale-95 disabled:opacity-40"
          >
            <SendHorizontal className="size-[18px]" />
          </button>
        </form>
        </div>
      )}
    </div>
  );
}
