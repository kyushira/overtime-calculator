import type { PayResult } from '../../types/payroll';
import { SummaryCards } from '../SummaryCards';

/**
 * Slim summary row fixed to the top of the Calculator tab, shown once the full summary has
 * scrolled away. Fixed, so showing it never changes the page height. It repeats figures already
 * in the full summary, so it is hidden from screen readers; when not visible it isn't rendered.
 */
export function SummaryBar({ visible, result, hidden, periodLabel, netLabel }: {
  visible: boolean;
  result: PayResult;
  hidden: boolean;
  periodLabel: string | null;
  netLabel: string;
}) {
  if (!visible) return null;
  return (
    <div aria-hidden className="fixed inset-x-0 top-0 z-20 pay-sticky lg:left-60">
      <div className="mx-auto max-w-6xl px-3 py-1.5 sm:px-6">
        <SummaryCards result={result} hidden={hidden} compact periodLabel={periodLabel} netLabel={netLabel} />
      </div>
    </div>
  );
}
