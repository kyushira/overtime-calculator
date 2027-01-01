import { useEffect, useState } from 'react';
import { createPersistGate } from './persistGate';

/**
 * useState that persists to localStorage. Falls back to `initial` on bad/missing data.
 * `migrate` upgrades data saved by older versions (and should fall back to defaults
 * for anything it can't read). Nothing is written until the value changes.
 */
export function useLocalStorage<T>(key: string, initial: T, migrate?: (raw: unknown) => T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return initial;
      const parsed: unknown = JSON.parse(raw);
      return migrate ? migrate(parsed) : (parsed as T);
    } catch {
      return initial;
    }
  });

  const [shouldWrite] = useState(() => createPersistGate(value));

  useEffect(() => {
    if (!shouldWrite(value)) return;
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage full / disabled — ignore */
    }
  }, [key, value, shouldWrite]);

  return [value, setValue] as const;
}
