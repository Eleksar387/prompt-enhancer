import { useState } from 'react'

const read = (key) => { try { return localStorage.getItem(key) === '1' } catch { return false } }
const write = (key, v) => { try { localStorage.setItem(key, v ? '1' : '0') } catch { /* private mode */ } }

// A folded group of controls whose header still says what is set inside.
// `forceOpen` is for a group holding a field the current mode requires.
export default function Fold({ id, title, summary, forceOpen = false, children }) {
  const key = `pe-fold-${id}`
  const [open, setOpen] = useState(() => read(key))
  const shown = open || forceOpen
  return (
    <div style={{ marginBottom: 12, background: 'var(--pe-rail)', border: '1px solid var(--pe-line)', borderRadius: 10 }}>
      <button type="button" aria-expanded={shown}
        onClick={() => { write(key, !shown); setOpen(!shown) }}
        style={{ display: 'flex', alignItems: 'baseline', gap: 10, width: '100%', background: 'none', border: 'none', padding: '10px 14px', cursor: 'pointer', textAlign: 'left' }}>
        <span style={{ fontSize: 11, color: 'var(--pe-ink-3)', display: 'inline-block', transform: shown ? 'rotate(90deg)' : 'none' }}>▶</span>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--pe-ink-2)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{title}</span>
        {!shown && <span style={{ flex: 1, minWidth: 0, fontSize: 13, color: 'var(--pe-ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{summary}</span>}
      </button>
      {/* Hidden rather than unmounted, so a field keeps its focus and cursor. */}
      <div style={{ display: shown ? 'block' : 'none', padding: '4px 14px 0' }}>{children}</div>
    </div>
  )
}
