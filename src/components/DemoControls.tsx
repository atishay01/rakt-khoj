import { ArrowRight } from 'lucide-react';
import type { MissingField, Plan, Translate } from '../types.ts';

interface Props {
  plan: Plan | null;
  missing: MissingField[];
  busy: boolean;
  // Plays one scripted step of the demo. The server's demoPlan() defines the steps.
  sample: (step: number) => void;
  t: Translate;
}

export function DemoControls({ plan, missing, busy, sample, t }: Props) {
  const reviewing = plan?.task === 'stock' && !missing.length;
  return (
    <div className="demo-controls">
      <div className="demo-buttons">
        {!plan && (
          <>
            <button className="primary" type="button" disabled={busy} onClick={() => sample(0)}>
              {t('demoStock')} <ArrowRight size={16} aria-hidden="true" />
            </button>
            <button className="secondary" type="button" disabled={busy} onClick={() => sample(4)}>
              {t('demoContacts')}
            </button>
            <button className="secondary" type="button" disabled={busy} onClick={() => sample(5)}>
              {t('demoCamps')}
            </button>
          </>
        )}
        {plan && missing.length > 0 && (
          <button className="primary" type="button" disabled={busy} onClick={() => sample(3)}>
            {t('demoComponent')} <ArrowRight size={16} aria-hidden="true" />
          </button>
        )}
        {reviewing && (
          <button
            className="secondary"
            type="button"
            disabled={busy || plan.governmentOnly}
            onClick={() => sample(1)}
          >
            {t('demoGovernment')}
          </button>
        )}
        {reviewing && (
          <button
            className="secondary"
            type="button"
            disabled={busy || plan.group === 'B-Ve'}
            onClick={() => sample(2)}
          >
            {t('demoNegative')}
          </button>
        )}
      </div>
    </div>
  );
}
