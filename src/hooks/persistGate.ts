/**
 * Decides whether a value should be written to storage. The value as loaded is never written back:
 * sync reads any write as an edit by the user, so merely opening a page must not make one. Once the
 * value has changed, every later one is written, including a change back to the loaded value.
 */
export function createPersistGate<T>(loaded: T): (value: T) => boolean {
  let changed = false;
  return (value) => {
    changed ||= !Object.is(value, loaded);
    return changed;
  };
}
