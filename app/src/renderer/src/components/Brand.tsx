/** Peerview logo: a play symbol made of three connected nodes. */
export function BrandMark({ size = 22, color = 'var(--accent)' }: { size?: number; color?: string }): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path d="M17 12L53 32L17 52Z" fill={color} opacity="0.22" />
      <path d="M17 12L53 32L17 52Z" stroke={color} strokeWidth="3.5" strokeLinejoin="round" />
      <circle cx="17" cy="12" r="6.5" fill={color} />
      <circle cx="53" cy="32" r="6.5" fill={color} />
      <circle cx="17" cy="52" r="6.5" fill={color} />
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
