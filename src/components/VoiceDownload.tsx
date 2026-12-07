import { useModalDialog } from '../hooks/use-modal-dialog.ts';
import type { Translate, VoiceProgress } from '../types.ts';

interface Props {
  open: boolean;
  progress: VoiceProgress;
  dismiss: () => void;
  setLowData: (value: boolean) => void;
  t: Translate;
}

export function VoiceDownload({ open, progress, dismiss, setLowData, t }: Props) {
  const dialog = useModalDialog(open);
  const complete = progress.stage === 'prepare';
  const loaded = progress.stage === 'download' ? progress.loaded || 0 : 0;
  const total = progress.stage === 'download' ? progress.total : undefined;
  const fraction = !complete && total ? Math.min(loaded / total, 1) : null;
  const megabytes = loaded / (1024 * 1024);
  return (
    <dialog
      ref={dialog}
      className="voice-picker download-dialog"
      aria-labelledby="download-title"
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
    >
      <h2 id="download-title">{t('preparing')}</h2>
      <p className="muted">{t('progressHelp')}</p>
      <div className="download-progress">
        <p>
          {complete
            ? t('preparing')
            : megabytes
              ? t('downloaded', { size: megabytes.toFixed(1) })
              : t('connecting')}
          {fraction !== null && <strong> {Math.round(fraction * 100)}%</strong>}
        </p>
        <progress aria-label={t('download')} max="1" value={complete ? 1 : (fraction ?? undefined)} />
      </div>
      <div className="dialog-actions">
        <button className="secondary" type="button" onClick={dismiss}>
          {t('continue')}
        </button>
        <button className="text-button" type="button" onClick={() => setLowData(true)}>
          {t('lowData')}
        </button>
      </div>
      <p className="small muted">{t('lowDataHelp')}</p>
    </dialog>
  );
}
