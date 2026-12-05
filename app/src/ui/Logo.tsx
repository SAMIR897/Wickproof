/** The Wickproof mark: a gold candle standing on a line, its lower wick stopped by the line. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden className="logo">
      <path d="M20 4v8" stroke="var(--gold)" strokeWidth="2.6" strokeLinecap="round" />
      <rect x="13" y="11.5" width="14" height="16" rx="3" fill="var(--gold)" />
      <path d="M20 27.5v3.5" stroke="var(--gold)" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M7 32.5h26" stroke="var(--gold)" strokeWidth="2.6" strokeLinecap="round" />
      <path className="logo-wick" d="M20 35v3" stroke="var(--neg)" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="wordmark">
      <Logo size={28} />
      <span>Wickproof</span>
    </span>
  );
}
