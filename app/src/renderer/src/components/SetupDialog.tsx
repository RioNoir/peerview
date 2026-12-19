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
        <h2 id="setup-title">Come vuoi collegarti?</h2>
        <p className="note">Puoi cambiare questa scelta in qualsiasi momento dalle impostazioni.</p>
        <div className="mode-grid" role="radiogroup" aria-label="Modalità di rete">
          {option(
            'cloud',
            'Cloud',
            'Nessuna installazione. Le persone si trovano tramite relay pubblici cifrati. Su alcune reti (NAT simmetrici, 4G) la connessione può non riuscire.'
          )}
          {option(
            'selfhosted',
            'Selfhosted',
            'Usi il tuo pacchetto Docker Peerview: relay privato e server TURN. Le connessioni passano sempre.'
          )}
        </div>
        {c.mode === 'selfhosted' && (
          <div className="form-grid">
            <label className="field">
              Indirizzo relay
              <input className="input" value={c.relayUrl} onChange={(e) => set('relayUrl', e.target.value.trim())} placeholder="wss://peerview.esempio.it/relay" />
            </label>
            <label className="field">
              Server TURN
              <input className="input" value={c.turnUrl} onChange={(e) => set('turnUrl', e.target.value.trim())} placeholder="turn:peerview.esempio.it:3478" />
            </label>
            <label className="field">
              Utente TURN
              <input className="input" value={c.turnUsername} onChange={(e) => set('turnUsername', e.target.value)} />
            </label>
            <label className="field">
              Password TURN
              <input className="input" type="password" value={c.turnCredential} onChange={(e) => set('turnCredential', e.target.value)} />
            </label>
            {!relayOk && c.relayUrl && <span className="note warn">L'indirizzo deve iniziare con wss://</span>}
          </div>
        )}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          {onCancel && (
            <button className="btn" onClick={onCancel}>
              Annulla
            </button>
          )}
          <button className="btn go" disabled={!valid} onClick={() => onSave(c)}>
            Continua
          </button>
        </div>
      </div>
    </div>
  )
}
