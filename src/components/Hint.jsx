import { useState } from 'react'

// A "?" beside a label: the explanation shows on hover, or stays open on click.
export default function Hint({ children }) {
  const [open, setOpen] = useState(false)
  const text = typeof children === 'string' ? children : undefined
  return (
    <>
      {/* a span, not a button: a <label> forwards clicks on its text to a button inside it */}
      <span role="button" tabIndex={0} aria-label="Help" aria-expanded={open} title={text}
        onClick={(e) => { e.preventDefault(); setOpen(v => !v) }}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(v => !v) } }}
        style={{ display: 'inline-block', textAlign: 'center', userSelect: 'none', width: 18, height: 18, borderRadius: '50%', border: '1px solid var(--pe-line)', background: open ? 'var(--pe-accent-bg)' : 'var(--pe-surface)', color: 'var(--pe-ink-3)', fontSize: 11, lineHeight: '16px', padding: 0, cursor: 'pointer', verticalAlign: 'middle', marginLeft: 6 }}>?</span>
      {open && (
        <span style={{ display: 'block', width: '100%', marginTop: 4, fontSize: 13, fontWeight: 400, color: 'var(--pe-ink-3)', textTransform: 'none', letterSpacing: 0, lineHeight: 1.5 }}>{children}</span>
      )}
    </>
  )
}
