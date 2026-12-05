import { useEffect, useRef } from 'react';
import { UNDO_LIFTED_POSITION, UNDO_REST_POSITION } from './barLayout';

export const UNDO_MS = 5000;

/**
 * A short confirmation with an Undo action, shown for five seconds. Announced politely so screen
 * readers hear it without the focus moving. The timer restarts for each toast (keyed by `id`).
 * `lifted` raises it above the sticky assign bar so neither covers the other. The owner clears
 * it on timeout or after Undo.
 */
export function UndoToast({ id, message, lifted, onUndo, onExpire }: {
  id: number;
  message: string;
  lifted: boolean;
  onUndo: () => void;
  onExpire: () => void;
}) {
  const expire = useRef(onExpire);
  expire.current = onExpire;
  useEffect(() => {
    const t = window.setTimeout(() => expire.current(), UNDO_MS);
    return () => window.clearTimeout(t);
  }, [id]);

  const position = lifted ? UNDO_LIFTED_POSITION : UNDO_REST_POSITION;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed inset-x-4 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-lg motion-safe:animate-[fade-up_200ms_ease-out] ${position}`}
    >
      <span className="tabular-nums">{message}</span>
      <button type="button" onClick={onUndo} className="min-h-11 shrink-0 rounded-lg px-3 font-semibold text-accent-bg focus-visible:ring-2 focus-visible:ring-white">
        Undo
      </button>
    </div>
  );
}
