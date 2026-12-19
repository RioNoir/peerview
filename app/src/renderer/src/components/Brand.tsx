/** Logo Peerview: la P con le onde di trasmissione. */
export function BrandMark({ size = 22, color = 'var(--accent)' }: { size?: number; color?: string }): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <g stroke={color} strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 54V12H27a11 11 0 0 1 0 22H14" strokeWidth="7" />
        <path d="M45 22a11 11 0 0 1 0 20" strokeWidth="4.5" opacity="0.75" />
        <path d="M52 15a20 20 0 0 1 0 34" strokeWidth="4.5" opacity="0.45" />
      </g>
    </svg>
  )
}

export function Brand({ size = 22 }: { size?: number }): React.JSX.Element {
  return (
    <span className="brand">
      <BrandMark size={size} />
      <span className="wordmark">peerview</span>
    </span>
  )
}
