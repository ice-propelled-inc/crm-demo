import { useEffect, useState } from 'react';
import { Command, Menu, Moon, PhoneCall, PlayCircle, RefreshCw, Sun, Headset } from 'lucide-react';
import { fmtDuration } from '@/lib/time';
import { navigate } from '@/lib/router';
import { useApp } from '@/store/app';
import { useUi } from '@/store/ui';
import { Live } from '@/live/engine';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/cn';
import { UserMenu } from '@/components/layout/Login';
import { Badge, Button, Tip, type Tone } from '@/components/ui';
import type { StatusBadge } from '@/types';

function StatusChip({ s, onClick, hint, grow }: { s: StatusBadge; onClick?: () => void; hint?: string; grow?: boolean }) {
  const { t } = useI18n();
  const tone = s.tone as Tone;
  const body = (
    <Badge tone={tone} dot pulse={tone === 'green' || tone === 'amber'} className={cn('h-6 max-w-[220px] min-w-0', onClick && 'cursor-pointer hover:brightness-95')}>
      <span className={cn('min-w-0 truncate', grow && 'hidden @3xl:inline')}>{t(s.text, s.vars)}</span>
      {onClick && <RefreshCw className="opacity-60" />}
    </Badge>
  );
  // A shrinking chip shows only its dot on a narrow top bar: the tooltip keeps the full text.
  const tip = [grow && t(s.text, s.vars), s.hint && t(s.hint), s.detail, hint].filter(Boolean).join(' · ');
  return (
    <Tip content={tip || undefined} side="bottom">
      {onClick
        ? <button type="button" onClick={onClick} className={cn('flex min-w-0 rounded-full', grow ? 'shrink' : 'shrink-0')}>{body}</button>
        : <span className={cn('flex min-w-0', grow ? 'shrink' : 'shrink-0')}>{body}</span>}
    </Tip>
  );
}

/** "On call · 00:48" while a conversation is in progress; a click opens it on the Live page. */
function OnCallChip() {
  const { t } = useI18n();
  const call = useApp(s => Object.values(s.calls).filter(c => c.status !== 'ended').sort((a, b) => b.started_at.localeCompare(a.started_at))[0]);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!call) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [call]);
  if (!call) return null;
  return (
    <button type="button" onClick={() => { useApp.setState({ activeCallId: call.id }); navigate('live'); }} className="flex shrink-0 rounded-full">
      <Badge tone="green" dot className="h-6 cursor-pointer hover:brightness-95"><PhoneCall />{t('topbar.onCall')} · <span className="font-mono">{fmtDuration(Math.max(0, now - Date.parse(call.started_at)))}</span></Badge>
    </button>
  );
}

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const { t } = useI18n();
  const mode = useApp(s => s.mode);
  const liveStatus = useApp(s => s.liveStatus);
  const lineStatus = useApp(s => s.lineStatus);
  const softphone = useApp(s => s.softphone);
  const { lang, setLang, theme, setTheme } = useUi();

  const sp: Record<string, StatusBadge | null> = {
    off: null,
    connecting: { text: 'softphone.connecting', tone: 'amber' },
    ready: { text: 'softphone.ready', tone: 'green' },
    error: { text: 'softphone.error', tone: 'red' },
  };

  return (
    <header className="@container vm-glass sticky top-0 z-30 mx-2 mt-2 flex h-14 shrink-0 items-center gap-2 rounded-[20px] border border-line px-3 shadow-card sm:px-4" style={{ top: 'env(safe-area-inset-top, 0px)' }}>
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={onMenu} aria-label={t('nav.menu')}><Menu /></Button>

      {mode === 'demo' && <Tip content={t('mode.demo.hint')} side="bottom"><span className="shrink-0"><Badge tone="violet" className="h-6"><PlayCircle />{t('mode.demo')}</Badge></span></Tip>}

      {/* Status chips take the free space and shrink (truncate) instead of sliding under the controls on the right. */}
      <div className="hidden min-w-0 flex-1 items-center gap-1.5 overflow-hidden @xl:flex">
        <OnCallChip />
        {liveStatus && <StatusChip s={liveStatus} />}
        {mode === 'live' && lineStatus && <StatusChip s={lineStatus} onClick={() => Live.syncPhoneLine()} hint={t('line.resync')} grow />}
        {mode === 'live' && sp[softphone] && (
          <Tip content={t('softphone.hint')} side="bottom">
            <span className="hidden min-w-0 shrink @4xl:flex"><Badge tone={sp[softphone]!.tone as Tone} className="h-6 min-w-0"><Headset className="shrink-0" /><span className="min-w-0 truncate">{t(sp[softphone]!.text)}</span></Badge></span>
          </Tip>
        )}
      </div>

      <div className="flex-1 @xl:hidden" />

      <Tip content={t('cmdk.hint')} side="bottom">
        <button type="button" onClick={() => useUi.setState({ cmdkOpen: true })} aria-label={t('cmdk.title')}
          className="hidden h-8 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-surface/60 px-2.5 text-xs font-medium text-muted transition hover:text-fg md:flex [&_svg]:size-3.5">
          <Command />K
        </button>
      </Tip>

      <UserMenu />

      <Tip content={t('lang.toggle')} side="bottom">
        <Button variant="ghost" size="sm" className="w-11 px-0 font-semibold tracking-wide" onClick={() => setLang(lang === 'ru' ? 'en' : 'ru')}>
          {lang === 'ru' ? 'RU' : 'EN'}
        </Button>
      </Tip>
      <Tip content={t('theme.toggle')} side="bottom">
        <Button variant="ghost" size="icon" onClick={e => setTheme(theme === 'dark' ? 'light' : 'dark', { x: e.clientX, y: e.clientY })} aria-label={t('theme.toggle')}>
          {theme === 'dark' ? <Sun /> : <Moon />}
        </Button>
      </Tip>
    </header>
  );
}
