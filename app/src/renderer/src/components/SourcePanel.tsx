import { useState, type ReactNode } from 'react'
import { AppWindow, ArrowLeftRight, Camera, ChevronDown, ChevronRight, Monitor, SlidersHorizontal } from 'lucide-react'
import { BITRATE_OPTIONS, CODECS, PRESETS, RESOLUTIONS, formatBitrate, matchPreset, type VideoSettings } from '../lib/settings'
import type { SelectedSource } from './SourcePicker'
import type { SavedSource } from '../lib/setup'
import { CollapsibleSection, Segmented, Select, Switch } from './ui'

interface Props {
  templates: ReactNode
  /** remembered source that is not available right now */
  waitingFor: SavedSource | null
  source: SelectedSource | null
  resolutionLabel: string
  /** largest mode of the current video device, to offer only the sizes it supports */
  maxSize: { width: number; height: number; fps: number } | null
  onChangeSource: () => void
  video: VideoSettings
  onVideo: (v: VideoSettings) => void
  /** shown between the source and the video quality */
  overlay: ReactNode
}

const KIND_LABEL = { screen: 'Entire screen', window: 'Application window', camera: 'Camera' } as const
const KIND_ICON = { screen: Monitor, window: AppWindow, camera: Camera } as const

export function SourcePanel({ templates, waitingFor, source, resolutionLabel, maxSize, onChangeSource, video, onVideo, overlay }: Props): React.JSX.Element {
  const [sourceOpen, setSourceOpen] = useState(true)
  const [videoOpen, setVideoOpen] = useState(false)
  const [advanced, setAdvanced] = useState(false)
  const preset = matchPreset(video)
  const set = <K extends keyof VideoSettings>(key: K, value: VideoSettings[K]): void => onVideo({ ...video, [key]: value })
  const KindIcon = source ? KIND_ICON[source.kind] : waitingFor ? KIND_ICON[waitingFor.kind] : Monitor

  return (
    <aside className="panel left" aria-label="Source and video quality">
      {templates}
      <hr className="divider" />

      <CollapsibleSection
        icon={Monitor}
        title="Source"
        open={sourceOpen}
        onToggle={() => setSourceOpen(!sourceOpen)}
        summary={source?.name ?? (waitingFor ? 'Not available' : 'None')}
        warn={!source && Boolean(waitingFor)}
      >
        <div className="source-card">
          <div className="source-thumb">
            {source?.thumbnail ? <img src={source.thumbnail} alt="" /> : <KindIcon size={32} aria-hidden="true" />}
          </div>
          <div className="source-info">
            <KindIcon size={16} className="accent" aria-hidden="true" />
            <div>
              <strong>{source?.name ?? waitingFor?.name ?? 'No source selected'}</strong>
              <span>{source ? `${KIND_LABEL[source.kind]}${resolutionLabel ? ` · ${resolutionLabel}` : ''}` : waitingFor ? 'Not available now' : 'Choose what to share'}</span>
            </div>
          </div>
          <button className="source-change" onClick={onChangeSource}>
            <ArrowLeftRight size={15} aria-hidden="true" />
            {source ? 'Change source' : 'Choose source'}
          </button>
        </div>
      </CollapsibleSection>
      <hr className="divider" />
      {overlay}
      <hr className="divider" />

      <CollapsibleSection
        icon={SlidersHorizontal}
        title="Video quality"
        open={videoOpen}
        onToggle={() => setVideoOpen(!videoOpen)}
        summary={PRESETS.find((p) => p.id === preset)?.label ?? 'Custom'}
      >
        <Segmented
          label="Preset"
          value={preset}
          options={PRESETS.map((p) => ({ value: p.id, label: p.label }))}
          onChange={(id) => onVideo({ ...video, ...PRESETS.find((p) => p.id === id)!.settings })}
        />
        <Select
          label="Resolution"
          value={video.resolution}
          options={RESOLUTIONS.filter((r) => !maxSize || !r.height || r.height <= maxSize.height || r.id === video.resolution).map((r) => ({
            value: r.id,
            label: r.id === 'source' && maxSize ? `Maximum (${maxSize.width}×${maxSize.height})` : r.label
          }))}
          onChange={(v) => set('resolution', v)}
        />
        <Segmented
          label="Frame rate"
          value={video.fps}
          options={[15, 30, 60, 120].map((f) => ({ value: f, label: String(f) }))}
          onChange={(v) => set('fps', v)}
        />
        <Select
          label="Bitrate per viewer"
          value={video.bitrate}
          options={BITRATE_OPTIONS.map((b) => ({ value: b, label: formatBitrate(b) }))}
          onChange={(v) => set('bitrate', v)}
        />

        <button className="disclosure" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>
          {advanced ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
          Advanced: encoder, codec, priority
        </button>
        {advanced && (
          <>
            <Segmented
              label="Encode with"
              value={video.encoder}
              options={[
                { value: 'gpu', label: 'Graphics card' },
                { value: 'cpu', label: 'Processor' }
              ]}
              onChange={(v) => set('encoder', v)}
            />
            <Select label="Codec" value={video.codec} options={CODECS.map((c) => ({ value: c.id, label: c.label }))} onChange={(v) => set('codec', v)} />
            <Segmented
              label="Priority"
              value={video.priority}
              options={[
                { value: 'auto', label: 'Auto' },
                { value: 'motion', label: 'Smoothness' },
                { value: 'detail', label: 'Sharpness' }
              ]}
              onChange={(v) => set('priority', v)}
            />
            {source?.kind !== 'camera' && <Switch label="Show cursor" checked={video.showCursor} onChange={(v) => set('showCursor', v)} />}
          </>
        )}
      </CollapsibleSection>
    </aside>
  )
}
