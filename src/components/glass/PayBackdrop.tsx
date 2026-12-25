/**
 * L0 colour behind the Pay glass (Liquid Glass spec §2). A fixed, decorative layer of four
 * large blobs; their placement lives in glass.css (.blob--*). Mounted by the Pay screen only.
 * Not an ancestor of any glass surface, so it never makes a backdrop root.
 */
export function PayBackdrop() {
  return (
    <div aria-hidden className="app-bg-layer pay-backdrop">
      <span className="blob blob--lav" />
      <span className="blob blob--green" />
      <span className="blob blob--pink" />
      <span className="blob blob--blue" />
    </div>
  );
}
