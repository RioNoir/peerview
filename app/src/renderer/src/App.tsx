import { useCallback, useEffect, useState } from 'react'
import Studio from './Studio'
import { SetupDialog } from './components/SetupDialog'
import { JoinDialog } from './components/JoinDialog'
import { ViewerScreen } from './components/ViewerScreen'
import { loadNetworkConfig, saveNetworkConfig, type NetworkConfig } from './net/config'
import type { Invite } from './net/invite'

type View = { kind: 'studio' } | { kind: 'watch'; invite: Invite; name: string }

export default function App(): React.JSX.Element {
  const [network, setNetwork] = useState<NetworkConfig | null>(loadNetworkConfig)
  const [editingNetwork, setEditingNetwork] = useState(false)
  const [joinLink, setJoinLink] = useState<string | null>(null)
  const [view, setView] = useState<View>({ kind: 'studio' })

  const openLink = useCallback((url: string) => setJoinLink(url), [])

  useEffect(() => {
    void window.peerview.takePendingLink().then((l) => l && openLink(l))
    return window.peerview.onDeepLink(openLink)
  }, [openLink])

  const saveNetwork = (c: NetworkConfig): void => {
    saveNetworkConfig(c)
    setNetwork(c)
    setEditingNetwork(false)
  }

  if (!network) return <SetupDialog initial={null} onSave={saveNetwork} />

  return (
    <>
      {view.kind === 'watch' ? (
        <ViewerScreen invite={view.invite} name={view.name} onLeave={() => setView({ kind: 'studio' })} />
      ) : (
        <Studio network={network} onOpenSettings={() => setEditingNetwork(true)} onOpenJoin={() => setJoinLink('')} />
      )}
      {editingNetwork && <SetupDialog initial={network} onSave={saveNetwork} onCancel={() => setEditingNetwork(false)} />}
      {joinLink !== null && (
        <JoinDialog
          initialLink={joinLink}
          onCancel={() => setJoinLink(null)}
          onJoin={(invite, name) => {
            setJoinLink(null)
            setView({ kind: 'watch', invite, name })
          }}
        />
      )}
    </>
  )
}
