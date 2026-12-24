interface Props {
  live: boolean
  stats: { label: string; value: string }[]
}

/** Technical figures of the stream. Sits outside the scrolling area, so it is always visible. */
export function StatsBar({ live, stats }: Props): React.JSX.Element {
  return (
    <footer className="stats-bar" aria-label={live ? 'Stream statistics' : 'Expected bandwidth'}>
      {stats.map((s) => (
        <span key={s.label}>
          {s.label} <strong>{s.value}</strong>
        </span>
      ))}
    </footer>
  )
}
