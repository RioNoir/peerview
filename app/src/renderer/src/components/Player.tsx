import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Check,
  LogOut,
  Maximize,
  MessageSquare,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  Settings,
  Volume1,
  Volume2,
  VolumeX
} from 'lucide-react'
import { QUALITY_OPTIONS, qualityLabel, type ViewerQuality } from '../net/quality'
import { BrandMark } from './Brand'
import { canEnhance } from '../lib/enhancer'
import { openDevicePlayer, usesDevicePlayer, watchDevicePlayer } from '../lib/devicePlayer'
import { FittedVideo } from './FittedVideo'

interface Props {
  stream: MediaStream | null
  title: string
  live: boolean
  quality: ViewerQuality
  onQuality: (q: ViewerQuality) => void
  /** absent when the room has no chat */
  chat: { open: boolean; unread: number; onToggle: () => void } | null
  fullscreen: boolean
  onFullscreen: () => void
  onLeave: () => void
  /** shown over the picture: connection state, password form… */
  children?: ReactNode
}

const HIDE_AFTER_MS = 2600
const VOLUME_KEY = 'peerview.volume'
const ENHANCE_KEY = 'peerview.enhance'

/** On by default, except on phones and tablets, where it would cost battery. */
function savedEnhance(): boolean {
  const saved = localStorage.getItem(ENHANCE_KEY)
  return saved ? saved === 'on' : window.matchMedia('(hover: hover)').matches
}

function savedVolume(): number {
  const v = Number(localStorage.getItem(VOLUME_KEY) ?? 1)
  return v >= 0 && v <= 1 ? v : 1
}

/** Video with classic player controls on top: they fade out while nobody touches them. */
export function Player(p: Props): React.JSX.Element {
  const [volume, setVolume] = useState(savedVolume)
  const [muted, setMuted] = useState(false)
  const [paused, setPaused] = useState(false)
  const [active, setActive] = useState(true)
  const [menuOpen, setMenuOpen] = useState(false)
  const [info, setInfo] = useState('')
  const [enhance, setEnhance] = useState(savedEnhance)
  const [canUseGpu, setCanUseGpu] = useState(canEnhance)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const clickTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const watching = p.live && p.stream !== null
  const visible = active || paused || menuOpen || !watching
  const silent = muted || volume === 0

  /** Shows the controls and restarts the countdown that hides them. */
  const wake = useCallback((): void => {
    setActive(true)
    clearTimeout(hideTimer.current)
    hideTimer.current = setTimeout(function hide() {
      // Never take away a control somebody is pointing at or has reached with the keyboard
      if (rootRef.current?.querySelector('.player-bar:hover, .player-bar :focus-visible')) hideTimer.current = setTimeout(hide, HIDE_AFTER_MS)
      else setActive(false)
    }, HIDE_AFTER_MS)
  }, [])

  useEffect(() => {
    wake()
    return () => {
      clearTimeout(hideTimer.current)
      clearTimeout(clickTimer.current)
    }
  }, [wake, watching])

  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    v.volume = volume
    v.muted = muted
    localStorage.setItem(VOLUME_KEY, String(volume))
  }, [volume, muted])

  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    const sync = (): void => setPaused(v.paused)
    // The player of the device has a mute button of its own
    const syncMuted = (): void => setMuted(v.muted)
    const unwatch = watchDevicePlayer(v)
    v.addEventListener('play', sync)
    v.addEventListener('pause', sync)
    v.addEventListener('volumechange', syncMuted)
    return () => {
      unwatch()
      v.removeEventListener('volumechange', syncMuted)
      v.removeEventListener('play', sync)
      v.removeEventListener('pause', sync)
    }
  }, [])

  useEffect(() => {
    if (!p.stream) return setInfo('')
    const t = setInterval(() => {
      const v = videoRef.current
      const fps = p.stream?.getVideoTracks()[0]?.getSettings().frameRate
      if (v?.videoWidth) setInfo(`${v.videoWidth}×${v.videoHeight}${fps ? ` · ${Math.round(fps)} fps` : ''}`)
    }, 1000)
    return () => clearInterval(t)
  }, [p.stream])

  // Close the quality menu when clicking elsewhere
  useEffect(() => {
    if (!menuOpen) return
    const close = (e: PointerEvent): void => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [menuOpen])

  const togglePlay = (): void => {
    const v = videoRef.current
    if (!v || !watching) return
    // Resuming a live stream always continues from now
    if (v.paused) void v.play().catch(() => undefined)
    else v.pause()
  }
  const changeVolume = (v: number): void => {
    setVolume(Math.min(1, Math.max(0, Math.round(v * 100) / 100)))
    setMuted(false)
  }
  const toggleMute = (): void => {
    if (volume === 0) changeVolume(0.5)
    else setMuted(!muted)
  }
  const toggleFullscreen = (): void => {
    if (videoRef.current && usesDevicePlayer()) openDevicePlayer(videoRef.current)
    else p.onFullscreen()
  }
  const togglePip = (): void => {
    if (document.pictureInPictureElement) void document.exitPictureInPicture()
    else void videoRef.current?.requestPictureInPicture().catch(() => undefined)
  }

  // Usual player shortcuts, unless the person is typing or on a control
  const onKey = useRef<(e: KeyboardEvent) => void>(() => undefined)
  onKey.current = (e) => {
    const el = e.target as HTMLElement
    if (e.key === 'Escape' && menuOpen) return setMenuOpen(false)
    if (!watching || e.ctrlKey || e.metaKey || e.altKey || el.closest('input, select, textarea')) return
    const onButton = Boolean(el.closest('button'))
    const key = e.key.toLowerCase()
    if ((key === ' ' && !onButton) || key === 'k') togglePlay()
    else if (key === 'm') toggleMute()
    else if (key === 'f') toggleFullscreen()
    else if (key === 'c' && p.chat) p.chat.onToggle()
    else if (key === 'arrowup' && !menuOpen) changeVolume((muted ? 0 : volume) + 0.05)
    else if (key === 'arrowdown' && !menuOpen) changeVolume((muted ? 0 : volume) - 0.05)
    else return
    e.preventDefault()
    wake()
  }
  useEffect(() => {
    const fn = (e: KeyboardEvent): void => onKey.current(e)
    window.addEventListener('keydown', fn)
    return () => window.removeEventListener('keydown', fn)
  }, [])

  const inApp = 'peerview' in window

  // On the picture: click = play/pause (only in the app), double click = fullscreen, tap = show or hide the controls
  const pointer = useRef('mouse')
  const onSurfaceClick = (): void => {
    if (!watching) return
    if (pointer.current !== 'mouse') {
      if (visible) setActive(false)
      else wake()
      return
    }
    // On the web page a stray click must not stop the stream: pausing is left to the button and the K / Space keys
    if (!inApp) return
    clearTimeout(clickTimer.current)
    clickTimer.current = setTimeout(togglePlay, 230)
  }

  const VolumeIcon = silent ? VolumeX : volume < 0.5 ? Volume1 : Volume2
  const classes = ['player', visible ? 'show' : '', inApp ? 'in-app' : '', inApp && navigator.userAgent.includes('Mac OS') && !p.fullscreen ? 'mac' : '']

  return (
    <div
      className={classes.filter(Boolean).join(' ')}
      ref={rootRef}
      onPointerMove={(e) => e.pointerType === 'mouse' && wake()}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(false)}
      onFocus={(e) => e.target.matches(':focus-visible') && wake()}
    >
      <div
        className="player-surface"
        onPointerDown={(e) => (pointer.current = e.pointerType)}
        onClick={onSurfaceClick}
        onDoubleClick={() => {
          clearTimeout(clickTimer.current)
          if (watching && pointer.current === 'mouse') toggleFullscreen()
        }}
      >
        <FittedVideo stream={p.stream} videoRef={videoRef} enhance={enhance && canUseGpu && watching} onEnhanceFail={() => setCanUseGpu(false)} />
      </div>

      {watching && paused && (
        <button className="player-resume" onClick={togglePlay} aria-label="Resume the live stream">
          <Play size={34} fill="currentColor" aria-hidden="true" />
        </button>
      )}
      {p.children}

      <div className="player-bar top">
        <BrandMark size={22} />
        <strong className="player-title">{p.title}</strong>
        <span className="spacer" />
        <button className="player-btn leave" onClick={p.onLeave} title="Leave the stream">
          <LogOut size={17} aria-hidden="true" />
          <span>Leave</span>
        </button>
      </div>

      {watching && (
        <div className="player-bar bottom">
          <button className="player-btn" onClick={togglePlay} aria-label={paused ? 'Play' : 'Pause'} title={paused ? 'Play (K)' : 'Pause (K)'}>
            {paused ? <Play size={22} fill="currentColor" aria-hidden="true" /> : <Pause size={22} fill="currentColor" aria-hidden="true" />}
          </button>
          <div className="player-volume">
            <button className="player-btn" onClick={toggleMute} aria-label={silent ? 'Unmute' : 'Mute'} title={silent ? 'Unmute (M)' : 'Mute (M)'}>
              <VolumeIcon size={22} aria-hidden="true" />
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={muted ? 0 : volume}
              aria-label="Volume"
              style={{ '--fill': `${(muted ? 0 : volume) * 100}%` } as React.CSSProperties}
              onChange={(e) => changeVolume(Number(e.target.value))}
            />
          </div>
          <span className={`player-live${paused ? ' paused' : ''}`}>
            <span className="dot" />
            {paused ? 'PAUSED' : 'LIVE'}
          </span>
          <span className="spacer" />
          {p.chat && (
            <button
              className={`player-btn${p.chat.open ? ' on' : ''}`}
              onClick={p.chat.onToggle}
              aria-pressed={p.chat.open}
              aria-label={p.chat.unread ? `Chat, ${p.chat.unread} unread` : 'Chat'}
              title="Chat (C)"
            >
              <MessageSquare size={20} aria-hidden="true" />
              {p.chat.unread > 0 && <span className="badge">{p.chat.unread > 99 ? '99+' : p.chat.unread}</span>}
            </button>
          )}
          <div className="player-menu-wrap" ref={menuRef}>
            <button
              className={`player-btn${menuOpen ? ' open' : ''}`}
              onClick={() => setMenuOpen(!menuOpen)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label={`Picture settings, quality ${qualityLabel(p.quality)}`}
              title="Picture settings"
            >
              <Settings size={20} aria-hidden="true" />
            </button>
            {menuOpen && (
              <div className="player-menu" role="menu" aria-label="Picture settings">
                <div className="player-menu-head">
                  Quality
                  <small>{info}</small>
                </div>
                {QUALITY_OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    role="menuitemradio"
                    aria-checked={o.value === p.quality}
                    onClick={() => {
                      p.onQuality(o.value)
                      setMenuOpen(false)
                    }}
                  >
                    <Check size={16} aria-hidden="true" />
                    {o.label}
                  </button>
                ))}
                <button
                  className="player-enhance"
                  role="menuitemcheckbox"
                  aria-checked={enhance && canUseGpu}
                  disabled={!canUseGpu}
                  onClick={() => {
                    localStorage.setItem(ENHANCE_KEY, enhance ? 'off' : 'on')
                    setEnhance(!enhance)
                  }}
                >
                  <span>
                    Enhance image
                    <small>{canUseGpu ? 'Sharper picture, using your graphics card' : 'Needs hardware acceleration in this browser'}</small>
                  </span>
                  <span className="player-switch" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
          {document.pictureInPictureEnabled && (
            <button className="player-btn pip" onClick={togglePip} aria-label="Picture in picture" title="Picture in picture">
              <PictureInPicture2 size={20} aria-hidden="true" />
            </button>
          )}
          <button
            className="player-btn"
            onClick={toggleFullscreen}
            aria-label={p.fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            title={p.fullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'}
          >
            {p.fullscreen ? <Minimize size={21} aria-hidden="true" /> : <Maximize size={21} aria-hidden="true" />}
          </button>
        </div>
      )}
    </div>
  )
}
