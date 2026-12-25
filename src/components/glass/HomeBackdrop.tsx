/**
 * Fixed colour layer behind the Home glass cards (Liquid Glass spec, section 2).
 * Glass only reads as glass over something bright and uneven, so the blobs sit half under
 * the card edges. Decorative: aria-hidden, no pointer events. Mounted on Home only.
 * Blob sizes and positions come from glass.css (.blob--*) and glass-home.css.
 */
export function HomeBackdrop() {
  return (
    <div aria-hidden className="app-bg-layer">
      <i className="blob blob--lav" />
      <i className="blob blob--green" />
      <i className="blob blob--pink" />
      <i className="blob blob--blue" />
      <i className="blob blob--lav home-blob-lav2" />
    </div>
  );
}
