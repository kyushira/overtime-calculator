import { useMemo } from 'react';
import type { FormState } from '../types/form';
import type { PayrollConfig } from '../types/payroll';
import { computePay } from '../utils/computePay';

/**
 * Turns raw form strings into validated numbers + the calculation result (see computePay).
 * Recomputes on every keystroke (cheap), so results update live.
 */
export function usePayrollForm(form: FormState, config: PayrollConfig) {
  return useMemo(() => computePay(form, config), [form, config]);
}
