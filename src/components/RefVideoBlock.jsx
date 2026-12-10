import { useEffect, useMemo, useRef, useState } from 'react'
import { MINIMAX_H3_PRESERVE_OPTIONS } from '../constants'
import {
  REF_VIDEO_TAKES, REF_VIDEO_MIN_SECONDS, REF_VIDEO_MAX_SECONDS, REF_VIDEO_MAX_BYTES, loadRefVideo,
  knownVideoDescription, refVideoFromSnap, selectSections, REF_VIDEO_EXTRAS, REF_VIDEO_UNSPLIT_MESSAGE,
} from '../refVideo'
import { blobUrlToBase64, imageHash } from '../utils'
import VideoLibraryGallery from './VideoLibraryGallery'
import { addSlot } from './Modal'

const field = { padding: '5px 8px', borderRadius: 6, border: '1px solid var(--pe-line)', background: 'var(--pe-surface)', color: 'var(--pe-ink)', fontSize: 13 }
const button = { padding: '5px 10px', borderRadius: 6, border: '1px solid var(--pe-line)', background: 'var(--pe-surface)', color: 'var(--pe-ink-2)', fontSize: 13, cursor: 'pointer' }

// The saved full description of this clip. `previous` is the
// text before the last save, for undo.
function SavedDescription({ stored, draft, setDraft, onSave }) {
  const [previous, setPrevious] = useState(undefined)
  const [error, setError] = useState('')
  const save = async (text) => {
    setError('')
    const before = stored
    try { await onSave(text); setPrevious(before); setDraft(text) } catch { setError('The description could not be saved.') }
  }
  return (
    <div>
      <div style={{ fontSize: 13, color: 'var(--pe-ink-3)', marginBottom: 4 }}>
        Saved description of the whole clip — used instead of asking the vision model again. Filled in by the first run; edit and save to change it.
      </div>
      <textarea style={{ ...field, width: '100%', boxSizing: 'border-box', minHeight: 130, resize: 'vertical', fontFamily: 'inherit' }}
        aria-label="Saved video description" value={draft} onChange={e => setDraft(e.target.value)} placeholder="— not described yet — (MOTION: / CAMERA: / CUTS: / APPEARANCE: / SETTING:)" />
      <div style={{ display: 'flex', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
        <button type="button" style={button} disabled={draft.trim() === stored} onClick={() => save(draft.trim())}>Save description</button>
        {stored && <button type="button" style={button} title="Clears it, so the next run asks the vision model" onClick={() => save('')}>Describe again</button>}
        {previous !== undefined && <button type="button" style={button} onClick={() => save(previous)}>↶ Undo description change</button>}
      </div>
      {error && <div style={{ fontSize: 13, color: 'var(--pe-danger)', marginTop: 4 }}>{error}</div>}
    </div>
  )
}

// The "Reference Video" part of the Ref2VA panel. `previous` holds the state
// before the last remove/replace so it can be undone (and redone).
export default function RefVideoBlock({ video, onChange, manualMode = false, library = null }) {
  const inputRef = useRef(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [previous, setPrevious] = useState(undefined)   // undefined = nothing to undo

  const swap = (next) => { setPrevious(video || null); onChange(next) }
  const add = async (file) => {
    if (!file) return
    setError(''); setBusy(true)
    try { swap(await loadRefVideo(file)) } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const patch = (p) => onChange({ ...video, ...p })

  // Hashing a 25 MB clip is not free: only when the bytes change.
  const hash = useMemo(() => (video ? imageHash(video.base64) : ''), [video?.base64])
  const stored = video && library ? knownVideoDescription(library.imageMeta, hash) : ''
  const [draft, setDraft] = useState(stored)
  useEffect(() => { setDraft(stored) }, [stored, hash])
  const sent = stored ? selectSections(stored, video) : ''
  const kept = !!library?.items.some(i => i.hash === hash && i.libraryId)

  const keep = async () => {
    setError('')
    try {
      if (draft.trim() !== stored) await library.onSaveDescription(hash, draft.trim())
      await library.onAdd(video)
    } catch { setError('The video could not be saved.') }
  }

  // A gallery pick goes through swap(), so the video it replaces can be undone.
  const pick = async (item) => {
    setError(''); setBusy(true)
    try { swap(refVideoFromSnap({ ...item, base64: await blobUrlToBase64(item.url) })) }
    catch { setError('Could not load that video — try again.') }
    finally { setBusy(false) }
  }

  // Two grid items of MinimaxRefPanel: the small add slot (order 0, beside the
  // image and voice slots) and, once a clip is attached, its full-width card.
  return (
    <div style={{ display: 'contents' }}>
      <div style={{ order: 0, minWidth: 0 }}>
        <div
          onClick={() => inputRef.current?.click()}
          onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); e.stopPropagation(); add(e.dataTransfer.files[0]) }}
          title={`Optional — one clip, ${REF_VIDEO_MIN_SECONDS}–${REF_VIDEO_MAX_SECONDS} s, MP4 or WebM, ≤${REF_VIDEO_MAX_BYTES / 1024 / 1024} MB. Described from still frames, without sound.`}
          style={addSlot}
        >
          {busy ? 'Reading video…' : video ? 'Replace video (1/1)' : '+ Video (0/1)'}
        </div>
        {library && <VideoLibraryGallery {...library} onPick={pick} />}
      </div>
      {(video || previous !== undefined || error) && (
        <div style={{ order: 2, gridColumn: '1 / -1', minWidth: 0 }}>
          {video && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 14px', background: 'var(--pe-surface)', border: '1px solid var(--pe-accent-line)', borderRadius: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ flex: 1, fontSize: 13.5, color: 'var(--pe-ink-3)' }}>Video 1 · {video.fileName} · {Number(video.duration).toFixed(1)} s</div>
            <button type="button" style={button} onClick={() => inputRef.current?.click()}>Replace</button>
            <button type="button" style={{ ...button, border: '1px solid var(--pe-danger-line)', background: 'var(--pe-danger-bg)', color: 'var(--pe-danger)' }} onClick={() => swap(null)}>Remove</button>
          </div>
          <video key={hash} controls muted preload="metadata" src={`data:${video.mediaType};base64,${video.base64}`} style={{ width: '100%', maxHeight: 240, borderRadius: 6, background: '#000' }} />
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 13, color: 'var(--pe-ink-3)' }}>
            <label>Take from video{' '}
              <select style={field} value={video.take} onChange={e => patch({ take: e.target.value })}>
                {REF_VIDEO_TAKES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </label>
            <label>Preservation{' '}
              <select style={field} value={video.preserve} onChange={e => patch({ preserve: e.target.value })}>
                {MINIMAX_H3_PRESERVE_OPTIONS.map(p => <option key={p.id} value={p.id} title={p.hint}>{p.label}</option>)}
              </select>
            </label>
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 13, color: 'var(--pe-ink-3)' }}>
            <span>Also keep from video:</span>
            {REF_VIDEO_EXTRAS.map(x => (
              <label key={x.field}>
                <input type="checkbox" checked={!!video[x.field]} onChange={e => patch({ [x.field]: e.target.checked })} /> {x.label}
              </label>
            ))}
          </div>
          <input style={{ ...field, width: '100%', boxSizing: 'border-box' }} value={video.note} aria-label="Video note"
            onChange={e => patch({ note: e.target.value })} placeholder='Note (optional) — e.g. "same walk, but on a beach"' />
          {library && (
            <>
              <SavedDescription key={hash} stored={stored} draft={draft} setDraft={setDraft}
                onSave={(text) => library.onSaveDescription(hash, text)} />
              {stored && (sent
                ? <div style={{ fontSize: 13, color: 'var(--pe-ink-3)' }}><strong>Sent to the writer:</strong> {sent}</div>
                : <div style={{ fontSize: 13, color: 'var(--pe-warn)' }}>⚠ {REF_VIDEO_UNSPLIT_MESSAGE}</div>)}
              <div>
                <button type="button" style={button} disabled={kept} onClick={keep}>{kept ? '✓ In library' : '💾 Save video + description'}</button>
              </div>
            </>
          )}
          <div style={{ fontSize: 13, color: manualMode ? 'var(--pe-warn)' : 'var(--pe-ink-3)' }}>{manualMode ? '⚠ ' : ''}Manual and template prompts and the Director timeline ignore the video.</div>
        </div>
          )}
          {previous !== undefined && (
            <button type="button" style={{ ...button, marginTop: 6 }} onClick={() => swap(previous)}>↶ Undo video change</button>
          )}
          {error && <div style={{ fontSize: 13, color: 'var(--pe-danger)', marginTop: 6 }}>{error}</div>}
        </div>
      )}
      <input ref={inputRef} type="file" accept="video/*" aria-label="Reference video file" style={{ display: 'none' }}
        onChange={e => { add(e.target.files[0]); e.target.value = '' }} />
    </div>
  )
}
