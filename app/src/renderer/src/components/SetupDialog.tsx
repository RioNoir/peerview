import { useState } from 'react'
import type { NetworkConfig, NetworkMode } from '../net/config'
import { Brand } from './Brand'

interface Props {
  initial: NetworkConfig | null
  onSave: (c: NetworkConfig) => void
  onCancel?: () => void
}

export function SetupDialog({ initial, onSave, onCancel }: Props): React.JSX.Element {
  const [c, setC] = useState<NetworkConfig>(
    initial ?? { mode: 'cloud', relayUrl: '', turnUrl: '', turnUsername: '', turnCredential: '' }
  )
  const set = <K extends keyof NetworkConfig>(k: K, v: NetworkConfig[K]): void => setC({ ...c, [k]: v })
  const relayOk = /^wss?:\/\/.+/.test(c.relayUrl)
  const valid = c.mode === 'cloud' || relayOk

  const option = (mode: NetworkMode, title: string, text: string): React.JSX.Element => (
    <button
      role="radio"
      aria-checked={c.mode === mode}
      className={`mode-card${c.mode === mode ? ' active' : ''}`}
      onClick={() => set('mode', mode)}
    >
      <strong>{title}</strong>
      <span>{text}</span>
    </button>
  )

  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="setup-title">
        {!initial && <Brand size={28} />}
        <h2 id="setup-title">How do you want to connect?</h2>
        <p className="note">You can change this at any time from the settings.</p>
        <div className="mode-grid" role="radiogroup" aria-label="Network mode">
          {option(
            'cloud',
            'Cloud',
            'Nothing to install. People find each other through encrypted public relays. On some networks (symmetric NAT, 4G) connections may fail.'
          )}
          {option(
            'selfhosted',
            'Selfhosted',
            'Use your own Peerview Docker package: private relay and TURN server. Connections always go through.'
          )}
        </div>
        {c.mode === 'selfhosted' && (
          <div className="form-grid">
            <label className="field">
              Relay address
              <input className="input" value={c.relayUrl} onChange={(e) => set('relayUrl', e.target.value.trim())} placeholder="wss://peerview.example.com/relay" />
            </label>
            <label className="field">
              TURN server
              <input className="input" value={c.turnUrl} onChange={(e) => set('turnUrl', e.target.value.trim())} placeholder="turn:peerview.example.com:3478" />
            </label>
            <label className="field">
              TURN username
              <input className="input" value={c.turnUsername} onChange={(e) => set('turnUsername', e.target.value)} />
            </label>
            <label className="field">
              TURN password
              <input className="input" type="password" value={c.turnCredential} onChange={(e) => set('turnCredential', e.target.value)} />
            </label>
            {!relayOk && c.relayUrl && <span className="note warn">The address must start with wss://</span>}
          </div>
        )}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          {onCancel && (
            <button className="btn" onClick={onCancel}>
              Cancel
            </button>
          )}
          <button className="btn go" disabled={!valid} onClick={() => onSave(c)}>
            Continue
          </button>
        </div>
      </div>
    </div>
  )
}
