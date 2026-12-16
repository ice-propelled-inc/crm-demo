/* Client simulator panel: a phone next to the desk — call, web chat or demo scenarios. */
import { useEffect, type ReactNode } from 'react';
import { MessageSquareText, PanelRightClose, Phone, PlayCircle, QrCode } from 'lucide-react';
import { useApp } from '@/store/app';
import { useUi, type PhoneTab } from '@/store/ui';
import { useCaller } from '@/sim/caller';
import { useChat } from '@/sim/chat';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/cn';
import { Button, Segmented, Tip } from '@/components/ui';
import { PhoneFrame } from './parts';
import { CallScreen } from './CallScreen';
import { ChatScreen } from './ChatScreen';
import { DemoScreen } from './DemoScreen';

const Dot = ({ on, tone = 'bg-emerald-500' }: { on: boolean; tone?: string }) =>
  on ? <span className={cn('size-1.5 rounded-full', tone)} /> : null;

export function PhoneDock({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const tab = useUi(s => s.phoneTab);
  const setTab = useUi(s => s.setPhoneTab);
  const setQrOpen = useUi(s => s.setQrOpen);
  const mode = useApp(s => s.mode);
  const name = useApp(s => s.config?.clinic.name || '');
  const running = useApp(s => s.replayRunning);
  const callView = useCaller(s => s.view);
  const chatActive = useChat(s => Boolean(s.callId) && s.mode !== 'ended');

  // Demo mode opens the scenarios; Live mode the call.
  useEffect(() => {
    const cur = useUi.getState().phoneTab;
    if (mode === 'demo' && cur !== 'demo') setTab('demo');
    if (mode === 'live' && cur === 'demo') setTab('call');
  }, [mode, setTab]);

  const inCall = callView !== 'idle' && callView !== 'ended';

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 px-4 pt-3.5 pb-2.5">
        <div className="min-w-0 flex-1">
          <div className="text-[13.5px] font-semibold tracking-tight text-fg">{t('phone.title')}</div>
          <div className="truncate text-xs text-muted">{t('phone.sub', { name })}</div>
        </div>
        <Tip content={t('nav.openOnPhone')} side="bottom">
          <Button variant="ghost" size="icon-sm" onClick={() => setQrOpen(true)} aria-label={t('nav.openOnPhone')}><QrCode /></Button>
        </Tip>
        <Tip content={t('nav.collapse')} side="bottom">
          <Button variant="outline" size="sm" onClick={onClose} aria-label={t('nav.collapse')}
            className="border-teal-500/50 bg-teal-500/10 font-semibold text-teal-700 hover:bg-teal-500/20 dark:text-teal-300"><PanelRightClose />{t('nav.hide')}</Button>
        </Tip>
      </div>
      <div className="px-4 pb-3">
        <Segmented<PhoneTab>
          value={tab}
          onChange={setTab}
          className="flex w-full [&>button]:flex-1 [&>button]:justify-center"
          options={([
            { value: 'call', label: t('phone.tab.call'), icon: <Phone /> },
            { value: 'chat', label: t('phone.tab.chat'), icon: <MessageSquareText /> },
            ...(mode === 'demo' ? [{ value: 'demo', label: t('phone.tab.demo'), icon: <PlayCircle /> }] : []),
          ] as { value: PhoneTab; label: string; icon: ReactNode }[]).map(o => ({
            ...o,
            label: (
              <span className="inline-flex items-center gap-1.5">
                {o.label}
                <Dot on={o.value === 'call' ? inCall : o.value === 'chat' ? chatActive : Boolean(running)} tone={o.value === 'demo' ? 'bg-violet-500' : 'bg-emerald-500'} />
              </span>
            ),
          }))}
        />
      </div>
      <div className="min-h-0 flex-1 px-5 pb-5">
        <PhoneFrame>
          {tab === 'call' ? <CallScreen /> : tab === 'chat' ? <ChatScreen /> : <DemoScreen />}
        </PhoneFrame>
      </div>
    </div>
  );
}
