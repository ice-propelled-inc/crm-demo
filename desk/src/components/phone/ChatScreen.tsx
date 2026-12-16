/* Customer side of the web chat (the chat Edge Function; the AI or the administrator replies). */
import { useState } from 'react';
import { MessageSquarePlus, SendHorizontal, ShieldAlert, X } from 'lucide-react';
import { useApp } from '@/store/app';
import { useChat, WebChat } from '@/sim/chat';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui';
import { BizIcon } from '@/components/BizIcon';
import { DemoNotice } from './CallScreen';
import { Bubble, Dots, useAutoScroll } from './parts';

export function ChatScreen({ standalone }: { standalone?: boolean }) {
  const { t } = useI18n();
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
  const send = async () => {
    const v = text;
    if (!v.trim()) return;
    setText('');
    if (!(await WebChat.send(v))) setText(v);
  };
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
            <span className="grid size-12 place-items-center rounded-2xl bg-teal-500/12 text-teal-600 dark:text-teal-300"><MessageSquarePlus className="size-6" /></span>
            <p className="text-[13px] text-fg-2">{t('chat.start')}</p>
            <p className="flex items-start gap-1.5 text-left text-[11px] leading-relaxed text-muted"><ShieldAlert className="mt-px size-3.5 shrink-0" />{t('chat.testData')}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {chat.messages.map((m, i) => (
              <Bubble key={m.id ?? i} m={m} mine={m.speaker === 'caller'} who={m.speaker === 'ai' ? t('chat.who.ai') : m.speaker === 'admin' ? t('chat.who.admin') : undefined} />
            ))}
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
        <form
          className="flex items-end gap-2 border-t border-line px-3 py-2.5"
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
            className="grid size-10 shrink-0 place-items-center rounded-full bg-teal-600 text-white shadow-md transition hover:bg-teal-500 active:scale-95 disabled:opacity-40"
          >
            <SendHorizontal className="size-[18px]" />
          </button>
        </form>
      )}
    </div>
  );
}
