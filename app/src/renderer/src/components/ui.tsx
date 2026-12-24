import { useId, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, type LucideIcon } from 'lucide-react'

/** Section heading with an icon, as used in every panel. */
export function SectionTitle({ icon: Icon, children, extra }: { icon: LucideIcon; children: ReactNode; extra?: ReactNode }): React.JSX.Element {
  return (
    <div className="section-title">
      <Icon size={14} aria-hidden="true" />
      <span>{children}</span>
      {extra}
    </div>
  )
}

interface CollapsibleProps {
  icon: LucideIcon
  title: string
  open: boolean
  onToggle: () => void
  /** what to know while the section is closed */
  summary?: ReactNode
  /** the summary is about a problem */
  warn?: boolean
  children: ReactNode
}

/** Section that takes a single line while closed. */
export function CollapsibleSection({ icon: Icon, title, open, onToggle, summary, warn, children }: CollapsibleProps): React.JSX.Element {
  const id = useId()
  return (
    <div>
      <button type="button" className="section-title section-toggle" onClick={onToggle} aria-expanded={open} aria-controls={id}>
        <Icon size={14} aria-hidden="true" />
        {title}
        <span className={`section-summary${warn ? ' warn' : ''}`}>{!open && summary}</span>
        {open ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
      </button>
      <div className="section-body" id={id} hidden={!open}>
        {children}
      </div>
    </div>
  )
}

interface SelectProps<T extends string | number> {
  label?: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  disabled?: boolean
  ariaLabel?: string
}

/** Native select (keeps OS menus and keyboard support) with Peerview styling. */
export function Select<T extends string | number>(p: SelectProps<T>): React.JSX.Element {
  const id = useId()
  const control = (
    <span className="select-wrap">
      <select
        id={id}
        className="select"
        value={String(p.value)}
        disabled={p.disabled}
        aria-label={p.label ? undefined : p.ariaLabel}
        onChange={(e) => {
          const opt = p.options.find((o) => String(o.value) === e.target.value)
          if (opt) p.onChange(opt.value)
        }}
      >
        {p.options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown size={16} className="select-chevron" aria-hidden="true" />
    </span>
  )
  if (!p.label) return control
  return (
    <div className="field">
      <label htmlFor={id}>{p.label}</label>
      {control}
    </div>
  )
}

interface SegmentedProps<T extends string | number> {
  label: string
  value: T | null
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}

/** Group of mutually exclusive buttons (radio group). */
export function Segmented<T extends string | number>(p: SegmentedProps<T>): React.JSX.Element {
  const id = useId()
  return (
    <div className="field">
      <span id={id}>{p.label}</span>
      <div className="segmented" role="radiogroup" aria-labelledby={id}>
        {p.options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={o.value === p.value}
            className={o.value === p.value ? 'active' : ''}
            onClick={() => p.onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** On/off switch. */
export function Switch({ label, checked, onChange, disabled }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }): React.JSX.Element {
  return (
    <label className={`switch-row${disabled ? ' disabled' : ''}`}>
      <span>{label}</span>
      <input type="checkbox" role="switch" className="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}
