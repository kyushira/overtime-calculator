import { describe, expect, it } from 'vitest';
import {
  addCategory,
  BUCKETS,
  budgetSummary,
  GENERAL_SAVINGS_ID,
  defaultBudget,
  setTargets,
  updateCategory,
  type BudgetState,
  type BudgetSummary,
} from './budgetModel';
import {
  assignBarState,
  bucketRows,
  categoryIcon,
  deltaTone,
  dueSoon,
  draftFromCategory,
  draftMonthly,
  draftToGoal,
  draftToInput,
  formatSGD,
  goalAmountText,
  goalDraftFrom,
  goalProgress,
  heroStatus,
  initialOpenBuckets,
  miniBarFraction,
  newCategoryDraft,
  newlyOffTarget,
  offTargetFlags,
  parseTargetInput,
  planBar,
  planCaption,
  targetsFromDraft,
} from './budgetView';
import type { GoalState } from './goalModel';
import type { Subscription } from '../subscriptions/subscriptionsModel';

/** 5 Dec 2026, local. */
const TODAY = new Date(2026, 11, 5);

function withCategory(state: BudgetState, id: string, bucket: 'needs' | 'wants' | 'savings', amount: number, yearly = false): BudgetState {
  return yearly
    ? addCategory(state, { name: id, amount: 0, bucket, yearly: true, annualAmount: amount, dueMonth: 3 }, id)
    : addCategory(state, { name: id, amount, bucket, yearly: false }, id);
}

function setAmount(state: BudgetState, id: string, amount: number): BudgetState {
  const c = state.categories.find((x) => x.id === id);
  if (!c) throw new Error(`no category ${id}`);
  return updateCategory(state, id, { name: c.name, amount, bucket: c.bucket, yearly: false });
}

function summary(state: BudgetState, income: number, subs = 0, goal: GoalState | null = null): BudgetSummary {
  return budgetSummary(state, subs, goal, income);
}

function sub(id: string, name: string, cost: number, nextRenewal: string): Subscription {
  return { id, name, cost, cycle: 'monthly', nextRenewal, paymentMethod: '' };
}

describe('formatSGD', () => {
  it('shows whole dollars for whole amounts and cents otherwise', () => {
    expect(formatSGD(400)).toBe('S$400');
    expect(formatSGD(61.67)).toBe('S$61.67');
    expect(formatSGD(240.004)).toBe('S$240');
  });
});

describe('planCaption and heroStatus', () => {
  it('captions the month and days to payday', () => {
    expect(planCaption(TODAY, 28)).toBe('December plan · 23 days to payday');
    expect(planCaption(new Date(2026, 11, 28), 28)).toBe('December plan · 0 days to payday');
  });

  it('colours the status line by plan status', () => {
    const base = defaultBudget();
    expect(heroStatus(summary(base, 0))).toEqual({ text: 'Add your salary to start a plan', tone: 'muted' });
    expect(heroStatus(summary(base, 1000))).toEqual({ text: 'S$1,000 unassigned', tone: 'sat' });
    const over = setAmount(base, 'food', 1200);
    expect(heroStatus(summary(over, 1000))).toMatchObject({ tone: 'bad' });
    // Every bucket at its target (needs 500, wants 300, savings 200) and nothing left over.
    let exact = setAmount(base, 'food', 500);
    exact = setAmount(exact, 'shopping', 300);
    exact = setAmount(exact, GENERAL_SAVINGS_ID, 200);
    expect(heroStatus(summary(exact, 1000))).toEqual({ text: 'On plan', tone: 'good' });
  });
});

describe('planBar', () => {
  it('sizes each segment by its budgeted share of income and puts the ticks at the targets', () => {
    let s = defaultBudget();
    s = setAmount(s, 'food', 2000); // needs 2000
    s = setAmount(s, 'shopping', 1200); // wants 1200
    s = setAmount(s, GENERAL_SAVINGS_ID, 800); // savings 800
    const bar = planBar(summary(s, 4000));
    expect(bar.segments.needs).toEqual({ left: 0, width: 50 });
    expect(bar.segments.wants).toEqual({ left: 50, width: 30 });
    expect(bar.segments.savings).toEqual({ left: 80, width: 20 });
    expect(bar.unassigned).toEqual({ left: 100, width: 0 });
    expect(bar.ticks).toEqual([50, 80]);
  });

  it('leaves the rest of the bar as unassigned', () => {
    const s = setAmount(defaultBudget(), 'food', 500);
    const bar = planBar(summary(s, 2000));
    expect(bar.segments.needs).toEqual({ left: 0, width: 25 });
    expect(bar.unassigned).toEqual({ left: 25, width: 75 });
  });

  it('clamps over-assigned money so the segments never pass 100 in total', () => {
    let s = defaultBudget();
    s = setAmount(s, 'food', 800);
    s = setAmount(s, 'shopping', 400);
    const bar = planBar(summary(s, 1000));
    expect(bar.segments.needs).toEqual({ left: 0, width: 80 });
    expect(bar.segments.wants).toEqual({ left: 80, width: 20 });
    expect(bar.segments.savings.width).toBe(0);
    expect(bar.unassigned.width).toBe(0);
    expect(bar.ticks).toEqual([50, 80]);
  });

  it('moves the ticks with edited targets', () => {
    const s = setTargets(defaultBudget(), { needs: 60, wants: 25, savings: 15 });
    expect(planBar(summary(s, 1000)).ticks).toEqual([60, 85]);
  });

  it('shows no segments with no income: the bar is greyed and only the targets show', () => {
    const s = setAmount(defaultBudget(), 'food', 300);
    const bar = planBar(summary(s, 0));
    expect(bar.segments.needs.width).toBe(0);
    expect(bar.unassigned).toEqual({ left: 0, width: 100 });
    expect(bar.ticks).toEqual([50, 80]);
  });
});

describe('bucketRows ordering', () => {
  const subs = { amount: 46, count: 3 };

  it('puts Subscriptions first, then the sinking row, then non-yearly needs in state order', () => {
    let s = defaultBudget();
    s = withCategory(s, 'road-tax', 'needs', 742, true);
    s = withCategory(s, 'gym', 'needs', 0);
    const rows = bucketRows(s, 'needs', subs).map((r) => (r.kind === 'category' ? r.category.id : r.kind));
    expect(rows).toEqual(['subscriptions', 'sinking', 'food', 'transport', 'bills', 'health', 'gym']);
  });

  it('leaves out the sinking row when there are no yearly needs', () => {
    const rows = bucketRows(defaultBudget(), 'needs', subs);
    expect(rows[0]).toEqual({ kind: 'subscriptions', amount: 46, count: 3 });
    expect(rows.some((r) => r.kind === 'sinking')).toBe(false);
  });

  it('sums the yearly needs monthly into the sinking row', () => {
    let s = withCategory(defaultBudget(), 'road-tax', 'needs', 742, true);
    s = withCategory(s, 'insurance', 'needs', 1200, true);
    const sinking = bucketRows(s, 'needs', subs)[1];
    expect(sinking).toEqual({ kind: 'sinking', monthly: 161.83, count: 2 });
  });

  it('keeps yearly wants and savings as normal rows and puts General savings first', () => {
    let s = withCategory(defaultBudget(), 'holiday', 'wants', 1200, true);
    s = withCategory(s, 'emergency', 'savings', 0);
    expect(bucketRows(s, 'wants', subs).map((r) => (r.kind === 'category' ? r.category.id : r.kind))).toEqual([
      'entertainment',
      'shopping',
      'other',
      'holiday',
    ]);
    expect(bucketRows(s, 'savings', subs).map((r) => (r.kind === 'category' ? r.category.id : r.kind))).toEqual([
      'general-savings',
      'emergency',
    ]);
  });
});

describe('initialOpenBuckets', () => {
  it('opens only the buckets that are off target', () => {
    const s = setAmount(defaultBudget(), 'shopping', 1000); // wants over target at income 1000
    expect(initialOpenBuckets(summary(s, 1000))).toEqual({ needs: false, wants: true, savings: true });
  });
});

describe('assignBarState', () => {
  it('is hidden with no income', () => {
    expect(assignBarState(summary(defaultBudget(), 0))).toEqual({ kind: 'hidden' });
  });

  it('is hidden when everything is assigned', () => {
    expect(assignBarState(summary(setAmount(defaultBudget(), 'food', 1000), 1000))).toEqual({ kind: 'hidden' });
  });

  it('offers the unassigned money to Savings', () => {
    const bar = assignBarState(summary(setAmount(defaultBudget(), 'food', 690), 1000));
    expect(bar).toEqual({ kind: 'unassigned', amount: 310, label: 'S$310 unassigned · Send to Savings' });
  });

  it('turns to Review when over-assigned, pointing at the most over bucket', () => {
    const s = setAmount(setAmount(defaultBudget(), 'food', 800), 'shopping', 290);
    const bar = assignBarState(summary(s, 1000));
    expect(bar).toEqual({
      kind: 'over',
      amount: 90,
      label: 'Budgeted S$90 more than income · Review',
      review: 'needs',
    });
  });

  it('has no review bucket when the overage is in no bucket', () => {
    const s = setAmount(defaultBudget(), GENERAL_SAVINGS_ID, 300);
    const bar = assignBarState(summary(s, 200));
    expect(bar).toMatchObject({ kind: 'over', review: null });
  });
});

describe('dueSoon', () => {
  const subs = [
    sub('a', 'Netflix', 18, '2026-12-20'),
    sub('b', 'Spotify', 9.5, '2026-12-08'),
    sub('c', 'Far away', 99, '2027-03-01'),
    sub('d', 'Past', 5, '2026-11-01'),
  ];

  it('counts and totals the renewals in the next 30 days, soonest first', () => {
    const d = dueSoon(subs, TODAY);
    expect(d.count).toBe(2);
    expect(d.total).toBe(27.5);
    expect(d.items.map((i) => i.sub.name)).toEqual(['Spotify', 'Netflix']);
  });

  it('is empty when nothing renews in the window', () => {
    expect(dueSoon([], TODAY)).toEqual({ count: 0, total: 0, items: [] });
  });
});

describe('category icons, tones and mini bars', () => {
  it('maps default names to icons, case-insensitively, with bucket fallbacks', () => {
    expect(categoryIcon('Food', 'needs')).toBe('Utensils');
    expect(categoryIcon(' entertainment ', 'wants')).toBe('Clapperboard');
    expect(categoryIcon('Gifts', 'wants')).toBe('Tag');
    expect(categoryIcon('General savings', 'savings')).toBe('PiggyBank');
  });

  it('gives every delta status a tone', () => {
    expect(deltaTone('over')).toBe('bad');
    expect(deltaTone('short')).toBe('sat');
    expect(deltaTone('room')).toBe('good');
    expect(deltaTone('ahead')).toBe('good');
    expect(deltaTone('on-target')).toBe('muted');
  });

  it('caps the mini bar at full and reads 0 with no target', () => {
    const s = setAmount(defaultBudget(), 'shopping', 900);
    expect(miniBarFraction(summary(s, 1000).buckets.wants)).toBe(1);
    expect(miniBarFraction(summary(defaultBudget(), 0).buckets.wants)).toBe(0);
    expect(miniBarFraction(summary(setAmount(defaultBudget(), 'food', 250), 1000).buckets.needs)).toBe(0.5);
  });
});

describe('category draft', () => {
  it('builds model input for a monthly category and rejects a bad name or amount', () => {
    const d = { ...newCategoryDraft('wants'), name: '  Gifts ', amount: '120' };
    expect(draftToInput(d)).toEqual({ name: 'Gifts', amount: 120, bucket: 'wants', yearly: false });
    expect(draftToInput({ ...d, name: '   ' })).toBeNull();
    expect(draftToInput({ ...d, name: 'x'.repeat(21) })).toBeNull();
    expect(draftToInput({ ...d, amount: '-5' })).toBeNull();
    expect(draftToInput({ ...d, amount: 'abc' })).toBeNull();
    expect(draftToInput({ ...d, amount: '' })?.amount).toBe(0);
  });

  it('builds yearly input with the derived monthly figure and validates the due month', () => {
    const d = { ...newCategoryDraft('needs'), name: 'Road tax', yearly: true, annual: '742', dueMonth: 3 };
    expect(draftMonthly(d)).toBe(61.83);
    expect(draftToInput(d)).toEqual({ name: 'Road tax', amount: 0, bucket: 'needs', yearly: true, annualAmount: 742, dueMonth: 3 });
    expect(draftToInput({ ...d, dueMonth: 13 })).toBeNull();
    expect(draftToInput({ ...d, annual: '' })).toMatchObject({ annualAmount: 0 });
    expect(draftMonthly({ ...d, annual: 'x' })).toBeNull();
  });

  it('round-trips an existing category into a draft', () => {
    const s = addCategory(defaultBudget(), { name: 'Road tax', amount: 0, bucket: 'needs', yearly: true, annualAmount: 742, dueMonth: 3 }, 'road');
    const c = s.categories.find((x) => x.id === 'road');
    if (!c) throw new Error('missing');
    expect(draftFromCategory(c)).toMatchObject({ name: 'Road tax', yearly: true, annual: '742', dueMonth: 3, amount: '' });
  });
});

describe('no-income plan', () => {
  it('shows the add-salary prompt, a greyed bar with only targets, and hides the assign bar', () => {
    const s = summary(setAmount(defaultBudget(), 'food', 300), 0);
    expect(s.status.kind).toBe('no-income');
    expect(heroStatus(s)).toEqual({ text: 'Add your salary to start a plan', tone: 'muted' });
    const bar = planBar(s);
    expect(bar.segments).toEqual({
      needs: { left: 0, width: 0 },
      wants: { left: 0, width: 0 },
      savings: { left: 0, width: 0 },
    });
    expect(bar.unassigned).toEqual({ left: 0, width: 100 });
    expect(bar.ticks).toEqual([50, 80]);
    expect(assignBarState(s)).toEqual({ kind: 'hidden' });
  });
});

describe('bucket open state', () => {
  it('returns only buckets that are off target now and were not before', () => {
    const s = summary(setAmount(defaultBudget(), 'food', 9000), 5000);
    const offNow = BUCKETS.filter((b) => s.buckets[b].offTarget);
    expect(offNow.length).toBeGreaterThan(0);
    expect(newlyOffTarget(offTargetFlags(s), s)).toEqual([]);
    expect(newlyOffTarget({ needs: false, wants: false, savings: false }, s)).toEqual(offNow);
  });
});

describe('targets draft', () => {
  it('parses only whole numbers from 0 to 100, ignoring surrounding spaces', () => {
    expect(parseTargetInput(' 50 ')).toBe(50);
    expect(parseTargetInput('0')).toBe(0);
    expect(parseTargetInput('')).toBeNull();
    expect(parseTargetInput('   ')).toBeNull();
    expect(parseTargetInput('12.5')).toBeNull();
    expect(parseTargetInput('-1')).toBeNull();
    expect(parseTargetInput('1e2')).toBeNull();
    expect(parseTargetInput('NaN')).toBeNull();
    expect(parseTargetInput('101')).toBeNull();
  });

  it('is valid only when all three are whole numbers that total 100', () => {
    expect(targetsFromDraft({ needs: '60', wants: '20', savings: '20' })).toEqual({
      total: 100,
      targets: { needs: 60, wants: 20, savings: 20 },
    });
    expect(targetsFromDraft({ needs: '60', wants: '25', savings: '20' })).toEqual({ total: 105, targets: null });
  });

  it('reports no total and no targets while any value is blank or not a whole number', () => {
    expect(targetsFromDraft({ needs: '', wants: '30', savings: '20' })).toEqual({ total: null, targets: null });
    expect(targetsFromDraft({ needs: '50', wants: 'abc', savings: '20' })).toEqual({ total: null, targets: null });
    expect(targetsFromDraft({ needs: '50', wants: '30.5', savings: '19.5' })).toEqual({ total: null, targets: null });
  });
});

describe('goal view', () => {
  const goal: GoalState = { v: 1, name: 'Japan trip', targetAmount: 15000, targetMonth: '2027-12', saved: 6400, contribution: 500 };

  it('gives progress and the amount line', () => {
    expect(goalProgress(goal)).toBe(0.4267);
    expect(goalProgress({ ...goal, saved: 20000 })).toBe(1);
    expect(goalAmountText(goal)).toBe('S$6,400 of S$15,000');
  });

  it('keeps the contribution when the goal is edited, and rejects an incomplete draft', () => {
    const draft = { ...goalDraftFrom(goal), name: 'Japan' };
    expect(draftToGoal(draft, goal)).toMatchObject({ name: 'Japan', contribution: 500 });
    expect(draftToGoal({ ...draft, target: '' }, goal)).toBeNull();
    expect(draftToGoal({ ...draft, targetMonth: '2027-13' }, null)).toBeNull();
    expect(draftToGoal({ ...draft, saved: '' }, null)).toMatchObject({ saved: 0, contribution: 0 });
  });

  it('disables Save for a saved amount that is NaN, negative or not finite', () => {
    const draft = goalDraftFrom(goal);
    expect(draftToGoal({ ...draft, saved: 'abc' }, goal)).toBeNull();
    expect(draftToGoal({ ...draft, saved: 'NaN' }, goal)).toBeNull();
    expect(draftToGoal({ ...draft, saved: '-5' }, goal)).toBeNull();
    expect(draftToGoal({ ...draft, saved: '1e400' }, goal)).toBeNull();
    expect(draftToGoal({ ...draft, saved: '6400.5' }, goal)).toMatchObject({ saved: 6400.5 });
  });
});
