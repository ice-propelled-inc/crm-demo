import type { ReactNode } from 'react';
import { Menu, Moon, PlayCircle, Radio, RefreshCw, Smartphone, Sun, Headset } from 'lucide-react';
import { useApp } from '@/store/app';
import { useUi } from '@/store/ui';
import { saveSettings, switchMode } from '@/store/actions';
import { Live } from '@/live/engine';
import { useI18n } from '@/i18n';
import { usePhoneOpen, useRole } from '@/hooks';
import { demoEnabled, isLiveConfigured } from '@/config';
import { cn } from '@/lib/cn';
import { UserMenu } from '@/components/layout/Login';
import { Badge, Button, Segmented, Tip, type Tone } from '@/components/ui';
import type { DataMode, OperationMode, StatusBadge } from '@/types';

const OPMODES: OperationMode[] = ['copilot', 'overflow', 'autonomous'];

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

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const { t } = useI18n();
  const mode = useApp(s => s.mode);
  const liveStatus = useApp(s => s.liveStatus);
  const lineStatus = useApp(s => s.lineStatus);
  const softphone = useApp(s => s.softphone);
  const settings = useApp(s => s.settings);
  const { lang, setLang, theme, setTheme, setPhoneOpen } = useUi();
  const phoneOpen = usePhoneOpen();
  const owner = useRole() === 'owner';

  const modes: { value: DataMode; label: string; icon: ReactNode; title: string; disabled?: boolean }[] = [
    { value: 'live', label: t('mode.live'), icon: <Radio />, title: isLiveConfigured() ? t('mode.live.hint') : t('mode.live.notConfigured'), disabled: !isLiveConfigured() },
    { value: 'demo', label: t('mode.demo'), icon: <PlayCircle />, title: t('mode.demo.hint'), disabled: !demoEnabled() },
  ];
  const sp: Record<string, StatusBadge | null> = {
    off: null,
    connecting: { text: 'softphone.connecting', tone: 'amber' },
    ready: { text: 'softphone.ready', tone: 'green' },
    error: { text: 'softphone.error', tone: 'red' },
  };

  return (
    <header className="@container sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-line bg-bg/80 px-3 backdrop-blur-xl sm:px-4" style={{ top: 'env(safe-area-inset-top, 0px)' }}>
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={onMenu} aria-label={t('nav.menu')}><Menu /></Button>

      <Segmented<DataMode> value={mode} onChange={m => switchMode(m)} options={modes} className="shrink-0" />

      {/* Status chips take the free space and shrink (truncate) instead of sliding under the controls on the right. */}
      <div className="hidden min-w-0 flex-1 items-center gap-1.5 overflow-hidden @xl:flex">
        {liveStatus && <StatusChip s={liveStatus} />}
        {mode === 'live' && lineStatus && <StatusChip s={lineStatus} onClick={() => Live.syncPhoneLine()} hint={t('line.resync')} grow />}
        {mode === 'live' && sp[softphone] && (
          <Tip content={t('softphone.hint')} side="bottom">
            <span className="hidden min-w-0 shrink @4xl:flex"><Badge tone={sp[softphone]!.tone as Tone} className="h-6 min-w-0"><Headset className="shrink-0" /><span className="min-w-0 truncate">{t(sp[softphone]!.text)}</span></Badge></span>
          </Tip>
        )}
      </div>

      <div className="flex-1 @xl:hidden" />

      {settings && (
        <label className="hidden shrink-0 items-center gap-2 @lg:flex">
          <span className="hidden text-xs font-medium whitespace-nowrap text-muted @3xl:inline">{t('asst.mode')}</span>
          <select
            value={settings.operation_mode}
            onChange={e => saveSettings({ operation_mode: e.target.value as OperationMode })}
            disabled={!owner}
            aria-label={t('asst.mode')}
            title={t('asst.mode')}
            className="h-8 cursor-pointer rounded-lg border border-line bg-surface px-2 text-[13px] font-medium text-fg shadow-card outline-none focus:ring-2 focus:ring-teal-500/30"
          >
            {OPMODES.map(m => <option key={m} value={m}>{t(`opmode.${m}` as 'opmode.copilot')}</option>)}
          </select>
        </label>
      )}

      <UserMenu />

      <Tip content={t('lang.toggle')} side="bottom">
        <Button variant="ghost" size="sm" className="w-11 px-0 font-semibold tracking-wide" onClick={() => setLang(lang === 'ru' ? 'en' : 'ru')}>
          {lang === 'ru' ? 'RU' : 'EN'}
        </Button>
      </Tip>
      <Tip content={t('theme.toggle')} side="bottom">
        <Button variant="ghost" size="icon" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={t('theme.toggle')}>
          {theme === 'dark' ? <Sun /> : <Moon />}
        </Button>
      </Tip>
      <Tip content={phoneOpen ? t('nav.collapse') : t('nav.expand')} side="bottom">
        <Button
          variant={phoneOpen ? 'soft' : 'ghost'}
          size="icon"
          onClick={() => setPhoneOpen(!phoneOpen)}
          aria-label={phoneOpen ? t('nav.collapse') : t('nav.expand')}
          aria-pressed={phoneOpen}
          className={cn(phoneOpen && 'text-teal-700 dark:text-teal-300')}
        >
          <Smartphone />
        </Button>
      </Tip>
    </header>
  );
}
