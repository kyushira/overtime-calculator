import { useCallback, useEffect, useState } from 'react';
import { BUDGET_STORAGE_KEY, defaultBudget, LEGACY_BUDGET_KEY, loadBudget, type BudgetState } from '../../budget/budgetModel';
import { GOAL_STORAGE_KEY, sanitiseGoal, type GoalState } from '../../budget/goalModel';
import { monthlyTotal, sanitiseSubscriptions, SUBSCRIPTIONS_STORAGE_KEY, type Subscription } from '../../subscriptions/subscriptionsModel';
import type { FormState } from '../../types/form';
import type { PayrollConfig } from '../../types/payroll';
import { DEFAULT_CONFIG } from '../../utils/defaults';
import { initialForm } from '../../utils/initialForm';
import { migrateConfig, migrateForm } from '../../utils/migrate';

/**
 * Everything the Budgeting screen reads, loaded once after mount (the page is client-only, so
 * localStorage is safe to read here). Budget and goal are the only things it writes, and only
 * on a user change; Pay's config and form, and the Subscriptions list, are read-only here.
 * Reading in an effect rather than in the first render keeps the server and client markup the same.
 */
export interface BudgetData {
  ready: boolean;
  budget: BudgetState;
  goal: GoalState | null;
  config: PayrollConfig;
  form: FormState;
  subscriptions: Subscription[];
  subscriptionsTotal: number;
  /** Fixed for this visit so the day count and the renewal window do not drift mid-view. */
  today: Date;
  /** Writes budget and goal together, so one undo can restore both. */
  commit: (next: { budget: BudgetState; goal: GoalState | null }) => void;
}

/** The raw stored value: undefined when absent, the parsed value otherwise. Unreadable JSON stays a non-null string so loadBudget still ignores it. */
function readRaw(key: string): unknown {
  let text: string | null;
  try {
    text = localStorage.getItem(key);
  } catch {
    return undefined;
  }
  if (text === null) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or disabled: the change stays in memory for this visit */
  }
}

export function useBudgetStore(): BudgetData {
  const [ready, setReady] = useState(false);
  const [budget, setBudget] = useState<BudgetState | null>(null);
  const [goal, setGoal] = useState<GoalState | null>(null);
  const [config, setConfig] = useState<PayrollConfig>(DEFAULT_CONFIG);
  const [form, setForm] = useState<FormState>(initialForm);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [today, setToday] = useState<Date>(() => new Date());

  useEffect(() => {
    const now = new Date();
    const v2 = readRaw(BUDGET_STORAGE_KEY);
    const v1 = readRaw(LEGACY_BUDGET_KEY);
    const loaded = loadBudget(v2 === undefined ? null : v2, v1 === undefined ? null : v1);
    setBudget(loaded);
    // Migrated from v1: persist the result once so later reads come from v2. The v1 key is never
    // touched, so the previous build can still read its data. A fresh default is not written:
    // sync would take it for an edit.
    if (v2 === undefined && v1 !== undefined) writeJson(BUDGET_STORAGE_KEY, loaded);
    setGoal(sanitiseGoal(readRaw(GOAL_STORAGE_KEY)));
    const savedConfig = readRaw('otcalc.config.v1');
    setConfig(savedConfig === undefined ? DEFAULT_CONFIG : migrateConfig(savedConfig));
    setForm(migrateForm(readRaw('otcalc.form.v1') ?? null, initialForm()));
    setSubscriptions(sanitiseSubscriptions(readRaw(SUBSCRIPTIONS_STORAGE_KEY) ?? null));
    setToday(now);
    setReady(true);
  }, []);

  const commit = useCallback((next: { budget: BudgetState; goal: GoalState | null }) => {
    setBudget(next.budget);
    setGoal(next.goal);
    writeJson(BUDGET_STORAGE_KEY, next.budget);
    writeJson(GOAL_STORAGE_KEY, next.goal);
  }, []);

  return {
    ready: ready && budget !== null,
    budget: budget ?? defaultBudget(),
    goal,
    config,
    form,
    subscriptions,
    subscriptionsTotal: monthlyTotal(subscriptions),
    today,
    commit,
  };
}
