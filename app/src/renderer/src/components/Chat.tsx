import { useEffect, useRef, useState } from 'react'
import { SendHorizontal } from 'lucide-react'
import { MAX_CHAT_TEXT, type ChatMsg } from '../net/chat'

interface Props {
  messages: ChatMsg[]
  /** own peer ID, to tell our messages apart */
  selfId: string
  disabled?: boolean
  empty: string
  onSend: (text: string) => void
}

function time(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

/** Room chat, shared by the host window, the app viewer and the web page. */
export function Chat({ messages, selfId, disabled, empty, onSend }: Props): React.JSX.Element {
  const [text, setText] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)
  const last = messages[messages.length - 1]

  // Follow the conversation, unless the reader scrolled back
  useEffect(() => {
    const el = listRef.current
    if (el && (atBottom.current || last?.from === selfId)) el.scrollTop = el.scrollHeight
  }, [last, selfId])

  const send = (): void => {
    if (!text.trim() || disabled) return
    onSend(text)
    setText('')
  }

  return (
    <div className="chat">
      <div
        className="chat-list"
        ref={listRef}
        role="log"
        aria-label="Chat messages"
        onScroll={(e) => {
          const el = e.currentTarget
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
        }}
      >
        {messages.length === 0 && <p className="chat-empty">{empty}</p>}
        {messages.map((m) => (
          <div key={m.id} className={`chat-msg${m.from === selfId ? ' mine' : ''}`}>
            <div className="chat-meta">
              <strong className={m.host ? 'host' : ''}>{m.name}</strong>
              <time dateTime={new Date(m.at).toISOString()}>{time(m.at)}</time>
            </div>
            <p>{m.text}</p>
          </div>
        ))}
      </div>
      <form
        className="chat-form"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <input
          className="input"
          value={text}
          maxLength={MAX_CHAT_TEXT}
          disabled={disabled}
          placeholder="Write a message"
          aria-label="Message"
          autoComplete="off"
          onChange={(e) => setText(e.target.value)}
        />
        <button className="btn go" type="submit" disabled={disabled || !text.trim()} aria-label="Send" title="Send">
          <SendHorizontal size={15} aria-hidden="true" />
        </button>
      </form>
    </div>
  )
}

/** Messages from others received while the chat was not visible. */
export function useUnread(messages: ChatMsg[], selfId: string, visible: boolean): number {
  const [seenAt, setSeenAt] = useState(0)
  const newest = messages[messages.length - 1]?.at ?? 0
  useEffect(() => {
    if (visible) setSeenAt(newest)
  }, [visible, newest])
  return visible ? 0 : messages.filter((m) => m.at > seenAt && m.from !== selfId).length
}
