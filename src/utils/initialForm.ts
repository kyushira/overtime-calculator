import type { FormState } from '../types/form';
import { DEFAULT_CONFIG, DEFAULT_NORMAL_SHIFTS } from './defaults';

/** Default payout month: this month if payday hasn't passed, else next month. */
function defaultPayoutMonth(payDay: number) {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() + (now.getDate() > payDay ? 1 : 0), 1);
  return { year: String(d.getFullYear()), month: String(d.getMonth() + 1) };
}

/** The Pay form as it is before anything is saved. Shared by the Pay app and Budgeting. */
export const initialForm = (): FormState => ({
  ...defaultPayoutMonth(DEFAULT_CONFIG.payDay),
  normalShifts: String(DEFAULT_NORMAL_SHIFTS),
  normalShiftEnd: '0645',
  inputMode: 'totals',
  weekdayOtHours: '',
  saturdayShifts: '',
  sundayShifts: '',
  publicHolidayShifts: '',
  entries: [],
  customDeductions: [],
  targetNet: '',
});
