import { describe, expect, it } from 'vitest';
import { createPersistGate } from './persistGate';

describe('createPersistGate', () => {
  it('does not write the value as loaded, even when asked twice', () => {
    const loaded: string[] = [];
    const shouldWrite = createPersistGate(loaded);
    expect(shouldWrite(loaded)).toBe(false);
    expect(shouldWrite(loaded)).toBe(false);
  });

  it('writes a change, and a change back to the loaded value', () => {
    const shouldWrite = createPersistGate(false);
    expect(shouldWrite(true)).toBe(true);
    expect(shouldWrite(false)).toBe(true);
  });
});
