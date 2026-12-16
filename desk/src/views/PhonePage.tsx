/* Customer phone page (#/phone, #/phone/chat; caller.html and chat.html redirect here): opened from the QR code. */
import { MessageSquareText, Moon, Phone, Sun } from 'lucide-react';
import { useApp } from '@/store/app';
import { useUi } from '@/store/ui';
import { openBusiness } from '@/store/actions';
import { useCaller } from '@/sim/caller';
import { useI18n } from '@/i18n';
import { useMedia } from '@/hooks';
import { navigate, useRoute } from '@/lib/router';
import { Button, Segmented } from '@/components/ui';
import { BizIcon } from '@/components/BizIcon';
import { PhoneFrame } from '@/components/phone/parts';
import { CallScreen } from '@/components/phone/CallScreen';
import { ChatScreen } from '@/components/phone/ChatScreen';

export function PhonePage() {
  const { t, lang } = useI18n();
  const { sub } = useRoute();
  const business = useApp(s => s.business);
  const businesses = useApp(s => s.businesses);
  const { setLang, theme, setTheme } = useUi();
  const inCall = useCaller(s => s.view !== 'idle' && s.view !== 'ended');
  const framed = useMedia('(min-width: 640px) and (min-height: 700px)');
  if (!business) return null;
  const tab = sub === 'chat' ? 'chat' : 'call';
  const screen = tab === 'chat' ? <ChatScreen standalone /> : <CallScreen standalone />;

  return (
    <div className="flex h-dvh flex-col bg-bg">
      <header className="flex items-center gap-2.5 border-b border-line bg-surface px-3 pb-2" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 0.5rem)' }}>
        <BizIcon id={business.id} icon={business.icon} image={business.app_icon} size={32} className="rounded-[10px]" />
        <select
          value={business.id}
          disabled={inCall}
          onChange={e => openBusiness(e.target.value)}
          aria-label={t('business.switch')}
          className="min-w-0 flex-1 cursor-pointer truncate bg-transparent text-[14.5px] font-semibold text-fg outline-none disabled:cursor-default"
        >
          {businesses.map(b => <option key={b.id} value={b.id}>{(lang === 'ru' && b.label_ru) || b.label}</option>)}
        </select>
        <Button variant="ghost" size="sm" className="w-10 px-0 font-semibold" onClick={() => setLang(lang === 'ru' ? 'en' : 'ru')} aria-label={t('lang.toggle')}>
          {lang.toUpperCase()}
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={e => setTheme(theme === 'dark' ? 'light' : 'dark', { x: e.clientX, y: e.clientY })} aria-label={t('theme.toggle')}>
          {theme === 'dark' ? <Sun /> : <Moon />}
        </Button>
      </header>
      <div className="border-b border-line bg-surface px-3 py-2">
        <Segmented<'call' | 'chat'>
          value={tab}
          onChange={v => navigate(v === 'chat' ? 'phone/chat' : 'phone')}
          className="mx-auto flex w-full max-w-md [&>button]:flex-1 [&>button]:justify-center"
          options={[
            { value: 'call', label: t('phone.tab.call'), icon: <Phone /> },
            { value: 'chat', label: t('phone.tab.chat'), icon: <MessageSquareText /> },
          ]}
        />
      </div>
      <main className="flex min-h-0 flex-1 flex-col">
        {framed ? (
          <div className="flex min-h-0 flex-1 justify-center p-6"><PhoneFrame>{screen}</PhoneFrame></div>
        ) : (
          <PhoneFrame bare className="mx-auto w-full max-w-md flex-1">{screen}</PhoneFrame>
        )}
      </main>
      <footer className="border-t border-line bg-surface px-4 pt-2 text-center" style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 0.5rem)' }}>
        <a
          href="#/overview"
          onClick={e => { e.preventDefault(); location.hash = '#/overview'; location.reload(); }}
          className="text-xs font-medium text-muted hover:text-fg"
        >
          {t('phone.openDesk')}
        </a>
      </footer>
    </div>
  );
}
