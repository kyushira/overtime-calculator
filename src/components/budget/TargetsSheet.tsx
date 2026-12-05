import { useState } from 'react';
import { BUCKETS, DEFAULT_TARGETS, validateTargets, type Bucket, type Targets } from '../../budget/budgetModel';
import { btnOutline, btnPrimary } from '../ui';
import { BottomSheet } from './BottomSheet';

const LABEL: Record<Bucket, string> = { needs: 'Needs', wants: 'Wants', savings: 'Savings' };

/**
 * Editable 50/30/20. Three whole numbers that must total 100; Save stays disabled until they do.
 * Saving changes the bucket targets and the bar ticks, not any category amounts.
 */
export function TargetsSheet({ targets, onSave, onClose }: { targets: Targets; onSave: (t: Targets) => void; onClose: () => void }) {
  const [vals, setVals] = useState<Record<Bucket, string>>({
    needs: String(targets.needs),
    wants: String(targets.wants),
    savings: String(targets.savings),
  });
  const nums = BUCKETS.map((b) => Number(vals[b]));
  const sum = nums.reduce((a, b) => a + b, 0);
  const next = { needs: nums[0], wants: nums[1], savings: nums[2] };
  const valid = validateTargets(next) && sum === 100;

  return (
    <BottomSheet title="Edit targets" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onSave(next);
        }}
      >
        {BUCKETS.map((b) => (
          <label key={b} className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium text-slate-700">
            {LABEL[b]}
            <span className="flex items-center gap-1">
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                step={1}
                value={vals[b]}
                onChange={(e) => setVals((v) => ({ ...v, [b]: e.target.value }))}
                className="min-h-11 w-20 rounded-xl border border-slate-200 bg-surface px-3 text-right text-[15px] tabular-nums text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
              <span aria-hidden className="text-slate-500">%</span>
            </span>
          </label>
        ))}
        <p className={`text-sm tabular-nums ${sum === 100 ? 'text-good' : 'text-bad'}`} aria-live="polite">
          {`Total ${sum}% ${sum === 100 ? '' : '· must be 100%'}`.trim()}
        </p>
        <div className="flex gap-2 pt-2">
          <button type="submit" disabled={!valid} className={`${btnPrimary} flex-1 min-h-11 disabled:opacity-40`}>
            Save
          </button>
          <button type="button" onClick={onClose} className={`${btnOutline} min-h-11`}>
            Cancel
          </button>
        </div>
        <button
          type="button"
          className="min-h-11 w-full text-sm font-medium text-slate-500"
          onClick={() => setVals({ needs: String(DEFAULT_TARGETS.needs), wants: String(DEFAULT_TARGETS.wants), savings: String(DEFAULT_TARGETS.savings) })}
        >
          Use 50 / 30 / 20
        </button>
      </form>
    </BottomSheet>
  );
}
