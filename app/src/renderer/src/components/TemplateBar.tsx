import { useState } from 'react'
import { BookmarkPlus, Check, LayoutTemplate, Save, Trash2, X } from 'lucide-react'
import type { Template } from '../lib/setup'
import { CollapsibleSection, Select } from './ui'

interface Props {
  templates: Template[]
  activeId: string
  /** the current settings differ from the active template */
  modified: boolean
  onApply: (id: string) => void
  onCreate: (name: string) => void
  onUpdate: () => void
  onDelete: () => void
}

/** Named sets of stream settings. Always starts collapsed, so it takes a single line. */
export function TemplateBar(p: Props): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const active = p.templates.find((t) => t.id === p.activeId)
  const taken = p.templates.some((t) => t.name.toLowerCase() === name?.trim().toLowerCase())

  const toggle = (): void => {
    setOpen(!open)
    setName(null)
    setConfirming(false)
  }

  return (
    <CollapsibleSection
      icon={LayoutTemplate}
      title="Template"
      open={open}
      onToggle={toggle}
      summary={active && (p.modified ? `${active.name} *` : active.name)}
    >
      {p.templates.length > 0 && (
        <div className="template-row">
          <Select
            ariaLabel="Template"
            value={active?.id ?? ''}
            options={[
              ...(active ? [] : [{ value: '', label: 'Choose a template' }]),
              ...p.templates.map((t) => ({ value: t.id, label: t.id === active?.id && p.modified ? `${t.name} *` : t.name }))
            ]}
            onChange={(id) => {
              setConfirming(false)
              if (id) p.onApply(id)
            }}
          />
          {active && (
            <button className="icon-btn" onClick={() => setConfirming(true)} aria-label={`Delete template ${active.name}`} title="Delete template">
              <Trash2 size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      {active && confirming && (
        <div className="template-confirm" role="alertdialog" aria-label="Delete template">
          <span>Delete “{active.name}”?</span>
          <button
            className="mini no"
            onClick={() => {
              setConfirming(false)
              p.onDelete()
            }}
          >
            Delete
          </button>
          <button className="mini" onClick={() => setConfirming(false)} autoFocus>
            Keep
          </button>
        </div>
      )}
      {name === null ? (
        <div className="template-actions">
          {active && p.modified && (
            <>
              <button className="btn" onClick={p.onUpdate} title={`Save the current settings in “${active.name}”`}>
                <Save size={14} aria-hidden="true" />
                Update
              </button>
              <button className="btn" onClick={() => p.onApply(active.id)} title="Go back to the saved settings">
                Reset
              </button>
            </>
          )}
          <button className="btn" onClick={() => setName('')}>
            <BookmarkPlus size={14} aria-hidden="true" />
            {p.templates.length ? 'Save as new' : 'Save current settings'}
          </button>
        </div>
      ) : (
        <form
          className="template-row"
          onSubmit={(e) => {
            e.preventDefault()
            if (!name.trim() || taken) return
            p.onCreate(name.trim())
            setName(null)
          }}
        >
          <input
            className="input"
            value={name}
            maxLength={40}
            placeholder="Template name"
            aria-label="Template name"
            autoFocus
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setName(null)}
          />
          <button className="icon-btn" type="submit" disabled={!name.trim() || taken} aria-label="Save template" title="Save">
            <Check size={15} aria-hidden="true" />
          </button>
          <button className="icon-btn" type="button" onClick={() => setName(null)} aria-label="Cancel" title="Cancel">
            <X size={15} aria-hidden="true" />
          </button>
        </form>
      )}
      {name !== null && taken && <span className="note warn">This name is already used.</span>}
    </CollapsibleSection>
  )
}
