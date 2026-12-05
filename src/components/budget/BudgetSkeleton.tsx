/**
 * Placeholder for the hero and three bucket cards, at roughly their final heights so the page
 * does not jump when the saved plan loads.
 */
export function BudgetSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading budget" className="space-y-3">
      <div className="h-[200px] rounded-xl bg-tile-lav motion-safe:animate-pulse" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-[72px] rounded-xl border border-card-border bg-surface motion-safe:animate-pulse" />
      ))}
    </div>
  );
}
