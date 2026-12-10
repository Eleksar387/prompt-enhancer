import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

// A centred popup over the page. Rendered into <body> so no parent can clip it.
// React events still bubble from a portal to its React parents, so drops are
// stopped here: otherwise a file dropped into a library popup would also land
// on whatever panel happens to own the popup.
// `hidden` keeps the popup mounted but out of the way while one of its images is
// being dragged onto a slot behind it.
export default function Modal({ title, onClose, hidden = false, children }) {
  const ref = useRef(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    const before = document.activeElement
    ref.current?.focus()
    const onKey = (e) => {
      // The image lightbox sits above this popup and owns Escape while open.
      if (e.key !== 'Escape' || document.querySelector('[data-testid="image-lightbox"]')) return
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName)) return   // don't lose a half-typed draft
      closeRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); before?.focus?.() }
  }, [])

  const swallow = (e) => { e.preventDefault(); e.stopPropagation() }

  return createPortal(
    <div
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}
      onDragOver={swallow} onDrop={swallow}
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(10,10,20,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, ...(hidden ? { visibility: 'hidden', pointerEvents: 'none' } : null) }}
    >
      <div
        ref={ref} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}
        style={{ width: 'min(900px, 100%)', maxHeight: '90vh', display: 'flex', flexDirection: 'column', background: 'var(--pe-rail)', border: '1px solid var(--pe-line)', borderRadius: 12, outline: 'none', fontFamily: 'var(--pe-font)', color: 'var(--pe-ink)' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 16px', borderBottom: '1px solid var(--pe-line)' }}>
          <strong style={{ fontSize: 15 }}>{title}</strong>
          <button type="button" onClick={onClose}
            style={{ padding: '5px 14px', borderRadius: 6, border: '1px solid var(--pe-line)', background: 'var(--pe-surface)', color: 'var(--pe-ink-2)', fontSize: 13, cursor: 'pointer' }}>
            Done
          </button>
        </div>
        <div style={{ padding: '14px 16px', overflowY: 'auto' }}>{children}</div>
      </div>
    </div>,
    document.body,
  )
}

// The button that opens a library popup; the same look for all three libraries.
export const libraryButton = {
  width: '100%', padding: '7px 10px', borderRadius: 8, border: '1px solid var(--pe-line)',
  background: 'var(--pe-surface)', color: 'var(--pe-ink-2)', fontSize: 13, cursor: 'pointer',
}

// The "+ add a file" cell above each library button in the H3 reference panel.
export const addSlot = {
  padding: '14px 8px', borderRadius: 8, border: '1px dashed var(--pe-line)', background: 'var(--pe-rail)',
  color: 'var(--pe-ink-3)', fontSize: 13, textAlign: 'center', cursor: 'pointer',
}
