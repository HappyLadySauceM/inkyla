export function CoreMark({ size = 32 }: { size?: number }) {
  return (
    <svg
      className="core-mark"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
    >
      <use href="/inkyla.svg#mark" />
    </svg>
  );
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 font-semibold tracking-tight">
      <CoreMark />
      {!compact && <span>inkyla</span>}
    </span>
  );
}
