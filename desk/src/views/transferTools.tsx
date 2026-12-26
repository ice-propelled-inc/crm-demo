/* Export and Import buttons of the JSON data files (lib/transfer.ts). */
import { useRef } from 'react';
import { toast } from 'sonner';
import { Download, Upload } from 'lucide-react';
import { useApp } from '@/store/app';
import { useI18n } from '@/i18n';
import { Button } from '@/components/ui';
import { applyConfig, downloadJson, exportConfig, fileName, readFile, TransferError, type TransferFile, type TransferKind } from '@/lib/transfer';
import { update, useDraft } from './dataTools';

export function TransferButtons({ kind, onExport, onImport }: {
  kind: TransferKind;
  /** The file to download (from the current draft or saved data). */
  onExport: () => TransferFile;
  /** Use a checked file; undefined = no Import button (read-only user). */
  onImport?: (file: TransferFile) => void;
}) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const business = useApp(s => s.business?.id || '');
  const what = t(`transfer.${kind}` as 'transfer.business-data');

  const pick = async (f: File | undefined) => {
    if (input.current) input.current.value = '';
    if (!f || !onImport) return;
    try {
      const file = readFile(kind, await f.text());
      onImport(file);
      if (kind !== 'shared-harness' && file.business !== business) toast.warning(t('transfer.otherBusiness', { from: file.business, to: business }));
      toast.success(t('transfer.imported', { what }));
    } catch (e) {
      toast.error(t('transfer.bad', { what, reason: e instanceof TransferError ? e.message : String(e) }));
    }
  };

  return (
    <>
      <Button variant="ghost" title={t('transfer.exportHelp', { what })} onClick={() => downloadJson(fileName(kind, business), onExport())}>
        <Download />{t('transfer.export')}
      </Button>
      {onImport && (
        <>
          <Button variant="ghost" title={t('transfer.importHelp', { what })} onClick={() => input.current?.click()}><Upload />{t('transfer.import')}</Button>
          <input ref={input} type="file" accept=".json,application/json" hidden onChange={e => void pick(e.target.files?.[0])} />
        </>
      )}
    </>
  );
}

/** Export and Import of a business config file kind; the import goes into the business data draft. */
export function ConfigTransfer({ kind, canImport }: { kind: 'business-data' | 'ai-settings'; canImport: boolean }) {
  const { config } = useDraft();
  const business = useApp(s => s.business?.id || '');
  return (
    <TransferButtons kind={kind} onExport={() => exportConfig(kind, business, config)}
      onImport={canImport ? file => update(d => applyConfig(d.config, file.data)) : undefined} />
  );
}
