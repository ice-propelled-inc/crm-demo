/* Assistant → Transcripts: the owner downloads every call and chat of a period (Markdown and JSON) to analyse
 * the conversations and improve the prompt. Live only. */
import { useState } from 'react';
import { FileJson, FileText, MessagesSquare } from 'lucide-react';
import { toast } from 'sonner';
import { subDays } from 'date-fns';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useApp } from '@/store/app';
import { bizNow, dateKey } from '@/lib/time';
import { useI18n } from '@/i18n';
import { useRole } from '@/hooks';
import { download, loadTranscripts, toMarkdown } from '@/lib/transcripts';
import { Button, Card, CardHeader, Empty, Field, Input } from '@/components/ui';


const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const periodForm = z.object({ from: day, to: day }).refine(v => v.from <= v.to, { path: ['to'] });

export function TranscriptExport() {
  const { t } = useI18n();
  const mode = useApp(s => s.mode);
  const business = useApp(s => s.business)!;
  const owner = useRole() === 'owner';
  const { register, handleSubmit, watch, formState } = useForm({
    resolver: zodResolver(periodForm), mode: 'onChange',
    defaultValues: { from: dateKey(subDays(bizNow(), 29)), to: dateKey(bizNow()) },
  });
  const [from, to] = watch(['from', 'to']);
  const [busy, setBusy] = useState<'md' | 'json' | null>(null);

  if (mode !== 'live') return <Card><Empty icon={<MessagesSquare />} title={t('harness.liveOnly')}>{t('tx.liveOnly')}</Empty></Card>;
  if (!owner) return <Card><Empty icon={<MessagesSquare />} title={t('users.ownerOnly')}>{t('tx.ownerOnly')}</Empty></Card>;

  const valid = formState.isValid;
  const run = (kind: 'md' | 'json') => handleSubmit(async ({ from, to }) => {
    setBusy(kind);
    try {
      const x = await loadTranscripts(business.id, from, to);
      const name = `transcripts-${business.id}-${from}_${to}`;
      if (kind === 'md') download(`${name}.md`, toMarkdown(x), 'text/markdown');
      else download(`${name}.json`, JSON.stringify(x, null, 2), 'application/json');
      toast.success(t('tx.done', { n: x.calls.length }));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  })();

  return (
    <Card>
      <CardHeader icon={<MessagesSquare />} title={t('tx.title')} sub={t('tx.sub')} />
      <div className="grid grid-cols-1 gap-3 border-t border-line p-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t('tx.from')}><Input type="date" max={to} {...register('from', { deps: 'to' })} /></Field>
          <Field label={t('tx.to')}><Input type="date" min={from} {...register('to', { deps: 'from' })} /></Field>
          <Button variant="primary" disabled={!valid || busy !== null} onClick={() => run('md')}>
            <FileText />{busy === 'md' ? t('tx.loading') : t('tx.markdown')}
          </Button>
          <Button disabled={!valid || busy !== null} onClick={() => run('json')}>
            <FileJson />{busy === 'json' ? t('tx.loading') : t('tx.json')}
          </Button>
        </div>
        <p className="text-[12.5px] leading-relaxed text-muted">{t('tx.help')}</p>
      </div>
    </Card>
  );
}
