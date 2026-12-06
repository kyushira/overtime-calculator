import { useLocalStorage } from './useLocalStorage';

/**
 * Privacy toggle state: mask pay and money figures (Pay tiles, Overview cards).
 * Remembered across reloads under one key, so Pay and the Overview agree.
 */
export function useHidePay() {
  return useLocalStorage<boolean>('otcalc.hidePay.v1', false, (raw) => raw === true);
}
