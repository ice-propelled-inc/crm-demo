/* Open questions for the FAQ: customer questions the AI did not answer. The owner writes the answer, the answer
 * goes into the FAQ of the draft, and the question is closed when the draft is saved. */
import { useState } from 'react';
import { AudioLines, MessageCircleQuestion, Plus, RefreshCw, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '@/store/app';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { required } from '@/lib/forms';
import { answerFaqQuestion, loadFaqQuestions, scanFaqQuestions, type FaqQuestion } from '@/store/actions';
import { errorText } from '@/lib/query';
import { useI18n } from '@/i18n';
import { navigate } from '@/lib/router';
import { Badge, Button, Card, CardHeader, Input, Select, Textarea } from '@/components/ui';

const answerForm = z.object({ question: required, answer: required });
const REASONS = ['no_answer', 'handoff', 'repeated', 'wrong'] as const;

function QuestionRow({ q }: { q: FaqQuestion }) {
  const { t, fmt } = useI18n();
  const { register, handleSubmit, formState } = useForm({ resolver: zodResolver(answerForm), mode: 'onChange', defaultValues: { question: q.question, answer: '' } });
  const reason = REASONS.includes(q.reason as typeof REASONS[number]) ? q.reason as typeof REASONS[number] : 'no_answer';
  return (
    <li className="rounded-xl border border-line bg-surface-2 p-3">
      <form className="grid grid-cols-1 gap-2" onSubmit={handleSubmit(v => answerFaqQuestion(q, v.question, v.answer))}>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <Badge tone={q.source === 'llm' ? 'violet' : 'gray'}>{t(q.source === 'llm' ? 'faqq.source.llm' : 'faqq.source.rule')}</Badge>
        <span>{t(`faqq.reason.${reason}`)}</span>
        {q.hits > 1 && <span>· {t('faqq.hits', { n: q.hits })}</span>}
        <span>· {fmt.shortDate(new Date(q.updated_at))}</span>
        {q.call_id && (
          <Button variant="ghost" size="xs" className="ml-auto" onClick={() => { useApp.setState({ activeCallId: q.call_id }); navigate('live'); }}>
            <AudioLines />{t('faqq.open')}
          </Button>
        )}
      </div>
      <Input {...register('question')} placeholder={t('data.q')} className="h-8 font-medium" />
      <Textarea {...register('answer')} placeholder={t('faqq.answer')} rows={2} className="bg-surface text-[12.5px]" />
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={!formState.isValid}>
          <Plus />{t('faqq.add')}
        </Button>
      </div>
      </form>
    </li>
  );
}

export function OpenQuestions() {
  const { t } = useI18n();
  const resolved = useApp(s => s.faqResolved);
  const business = useApp(s => s.business!.id);
  const [days, setDays] = useState(30);
  const key = ['faq-questions', business];
  const q = useQuery({ queryKey: key, queryFn: loadFaqQuestions });
  const list = q.data;
  const error = errorText(q.error);
  const load = () => void q.refetch();
  const client = useQueryClient();
  const scanning = useMutation({
    mutationFn: () => scanFaqQuestions(days),
    onSuccess: out => {
      toast.success(t('faqq.scanned', { added: out.added, scanned: out.scanned, total: out.total }));
      void client.invalidateQueries({ queryKey: key });
    },
    onError: e => toast.error(e.message),
  });
  const scan = () => scanning.mutate();

  const open = (list || []).filter(q => !resolved.includes(q.id));
  return (
    <Card className="mb-4">
      <CardHeader icon={<MessageCircleQuestion />} title={t('faqq.title')} sub={t('faqq.sub')} right={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="icon-sm" onClick={load} aria-label={t('faqq.refresh')} title={t('faqq.refresh')}><RefreshCw /></Button>
          <Select value={days} onChange={e => setDays(Number(e.target.value))} className="h-8 w-auto text-[12.5px]" aria-label={t('faqq.period')}>
            {[7, 30, 90].map(n => <option key={n} value={n}>{t('faqq.days', { n })}</option>)}
          </Select>
          <Button size="sm" onClick={scan} disabled={scanning.isPending}><Sparkles />{scanning.isPending ? t('faqq.scanning') : t('faqq.scan')}</Button>
        </div>
      } />
      <div className="border-t border-line p-4">
        {error && <p className="text-[13px] text-rose-600">{error}</p>}
        {!list && !error && <p className="text-[13px] text-muted">{t('common.loading')}</p>}
        {list && !open.length && <p className="text-[13px] text-muted">{t('faqq.empty')}</p>}
        {resolved.length > 0 && <p className="mb-3 text-[13px] text-amber-700">{t('faqq.saveHint', { n: resolved.length })}</p>}
        {open.length > 0 && <ul className="grid grid-cols-1 gap-3 @4xl:grid-cols-2">{open.map(q => <QuestionRow key={q.id} q={q} />)}</ul>}
      </div>
    </Card>
  );
}
