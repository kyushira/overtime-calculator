import type { Bucket } from './budgetModel';

/**
 * Bucket colour tokens, the one place the Budgeting screens take a bucket's colours from. Names
 * come from BUCKET_LABEL in budgetModel. Needs is accent, Wants is sat, Savings is good; over
 * target overrides an edge with bad (see BucketCard). Existing tokens only.
 */
export const BUCKET_TONE: Record<Bucket, { edge: string; fill: string; chip: string }> = {
  needs: { edge: 'border-l-accent', fill: 'bg-accent', chip: 'bg-accent-bg text-accent' },
  wants: { edge: 'border-l-sat', fill: 'bg-sat', chip: 'bg-sat-bg text-sat' },
  savings: { edge: 'border-l-good', fill: 'bg-good', chip: 'bg-good-bg text-good' },
};
