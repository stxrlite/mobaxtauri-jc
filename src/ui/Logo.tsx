/**
 * Product mark: a prompt chevron and cursor bar. One of the few places the
 * brand color appears; it never sits inside a border or tile.
 */
export function Logo({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      role="img"
      aria-label="MobaXTauri"
    >
      <path
        d="M4 6.5 10 12l-6 5.5"
        stroke="var(--color-brand)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M12.5 18h7.5" stroke="var(--color-text)" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}
