import { memo, useEffect, useRef, useState } from 'react'
import { loadRefVideo, knownVideoDescription, selectSections } from '../refVideo'
import { blobUrlToBase64 } from '../utils'

const CAP = 20 // each row holds a <video>

// What a row shows: the part its settings would send, else the raw text.
export function rowDescription(item, imageMeta) {
  const full = knownVideoDescription(imageMeta, item.hash)
  return selectSections(full, item) || full
}

export function VideoLibraryRow({ item, imageMeta, onPick, onRemove }) {
  const described = rowDescription(item, imageMeta)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', flexShrink: 0, gap: 6, padding: '8px 10px', background: 'var(--pe-surface)', border: '1px solid var(--pe-line)', borderRadius: 8 }}>
      <video src={item.url} controls muted preload="metadata" style={{ width: '100%', height: 120, borderRadius: 4, background: '#000' }} />
      <div style={{ minWidth: 0, fontSize: 12.5, color: 'var(--pe-ink-3)' }}>
        <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {item.libraryId ? '💾 ' : ''}{item.fileName} · {Number(item.duration).toFixed(1)} s
        </div>
        <div title={described} style={{ marginTop: 3, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
          {described || '— not described yet —'}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <button type="button" onClick={() => onPick(item)} style={{ flexShrink: 0, padding: '5px 10px', borderRadius: 6, border: '1px solid var(--pe-accent-line)', background: 'var(--pe-surface)', color: 'var(--pe-ink)', fontSize: 13, cursor: 'pointer' }}>Use</button>
        {item.libraryId && onRemove && (
          <button type="button" onClick={() => onRemove(item)} title="Remove this video from the library"
            style={{ flexShrink: 0, width: 22, height: 22, borderRadius: '50%', border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700, padding: 0, background: 'var(--pe-danger-bg)', color: 'var(--pe-danger)' }}>✕</button>
        )}
      </div>
    </div>
  )
}

// "♻ Reuse video": clips of past generations plus the ones saved or added here.
function VideoLibraryGallery({ items = [], imageMeta = {}, onAdd, onRemove, onPick }) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [removed, setRemoved] = useState([]) // bytes of removed items, newest last, for undo
  const touchedRef = useRef(false)
  const inputRef = useRef(null)

  useEffect(() => {
    if (!touchedRef.current && items.length > 0) setOpen(true)
  }, [items.length])

  const addFiles = async (files) => {
    setError('')
    for (const file of Array.from(files || [])) {
      try { await onAdd(await loadRefVideo(file)) } catch (e) { setError(`${file.name}: ${e.message}`) }
    }
  }
  // The bytes are fetched BEFORE deleting, so the removal can always be undone.
  const remove = async (item) => {
    setError('')
    try {
      const base64 = await blobUrlToBase64(item.url)
      await onRemove(item.libraryId)
      setRemoved(r => [...r, { ...item, id: item.libraryId, base64 }])
    } catch { setError('The video could not be removed.') }
  }
  const undoRemove = async () => {
    const last = removed[removed.length - 1]
    setError('')
    try { await onAdd(last); setRemoved(r => r.slice(0, -1)) } catch { setError('The video could not be restored.') }
  }

  return (
    <div style={{ marginTop: 10 }}
      onDragOver={e => e.preventDefault()}
      onDrop={e => { e.preventDefault(); e.stopPropagation(); addFiles(e.dataTransfer.files) }}>
      <button type="button" onClick={() => { touchedRef.current = true; setOpen(v => !v) }}
        style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--pe-ink-3)', fontSize: 13, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
        <span style={{ display: 'inline-block', transform: open ? 'rotate(90deg)' : 'rotate(0deg)' }}>▶</span>
        ♻ Reuse video ({items.length})
      </button>
      {open && (
        <div style={{ marginTop: 10, background: 'var(--pe-rail)', border: '1px solid var(--pe-line)', borderRadius: 10, padding: '12px 14px' }}>
          <p style={{ fontSize: 13, color: 'var(--pe-ink-3)', margin: '0 0 10px', lineHeight: 1.5 }}>
            Videos from past generations, plus saved ones (💾, kept even if the history is cleared). "Use" attaches one with its saved description.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 480, overflowY: 'auto' }}>
            {items.slice(0, CAP).map(item => (
              <VideoLibraryRow key={item.hash} item={item} imageMeta={imageMeta} onPick={onPick} onRemove={remove} />
            ))}
          </div>
          {items.length > CAP && <p style={{ fontSize: 13, color: 'var(--pe-ink-3)', margin: '8px 0 0' }}>Showing {CAP} of {items.length}.</p>}
          <button type="button" onClick={() => inputRef.current?.click()}
            style={{ marginTop: 8, width: '100%', padding: 10, borderRadius: 8, border: '1px dashed var(--pe-line)', background: 'var(--pe-surface)', color: 'var(--pe-ink-3)', fontSize: 13, cursor: 'pointer' }}>
            + Add video file(s) to the library — click or drag & drop
          </button>
        </div>
      )}
      {removed.length > 0 && (
        <button type="button" onClick={undoRemove}
          style={{ marginTop: 6, padding: '5px 10px', borderRadius: 6, border: '1px solid var(--pe-line)', background: 'var(--pe-surface)', color: 'var(--pe-ink-2)', fontSize: 13, cursor: 'pointer' }}>
          ↶ Undo remove ({removed[removed.length - 1].fileName})
        </button>
      )}
      {error && <div style={{ fontSize: 13, color: 'var(--pe-danger)', marginTop: 6 }}>{error}</div>}
      <input ref={inputRef} type="file" accept="video/*" multiple aria-label="Video library files" style={{ display: 'none' }}
        onChange={e => { addFiles(e.target.files); e.target.value = '' }} />
    </div>
  )
}

export default memo(VideoLibraryGallery)
