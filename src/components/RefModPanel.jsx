import { useState } from 'react'
import Hint from './Hint'
import { normalizeRefModFile, refModVoiceKey, REF_MOD_ROLE_IDS } from '../refmods'
import { MINIMAX_H3_REF_ROLES } from '../constants'
import { assignVoice, canHaveVoice } from '../voiceBinding'
import { btn } from '../utils'
import { generateId } from '../db'
import { fetchComfyRefModFiles } from '../comfy'
import { shrinkToJpeg } from '../utils'

// Presentational RefMod panel — a smaller sibling of LoraPanel.jsx for
// MiniMax H3's RefMods. Unlike LoRAs, a RefMod has no trigger word at all
// (confirmed against the ComfyUI-MiniMaxH3Mod pack's own README — it loads
// purely via file/strength, with no activation phrase or <Subject n> tag),
// and no kind concept (no character-vs-style split, nothing bound to a
// reference image), so this drops everything LoraPanel has for that: the
// kind filter/buttons and the hidden-count note. Everything else — the chip
// row, the per-chip subject field (who a note describes), Manage CRUD, and
// the ComfyUI scan → checklist → import flow — mirrors it closely.


// Strips any subfolder (`\` or `/`) and extension, for "similar to existing" hints only.
const basename = (f) => (f || '').split(/[\\/]/).pop().replace(/\.[^.]+$/, '')

export default function RefModPanel({
  refMods = [], activeIds = [], editable = true,
  onToggle, onSaveRefMods, hint = '',
  subjects = {}, onSubjectChange,
  // Voice samples loaded in the reference panel, and the active RefMods that can speak:
  // [{ key: 'refmod:<id>', label: '<Subject 1>', name }] (empty outside H3 Reference mode).
  audios = [], onAudiosChange, voiceSubjects = [],
  comfyUrl = '',
  // (base64, mediaType, refMod) => Promise<string> — one-off vision description of an
  // image of what the RefMod depicts. Omit to hide the button (no vision model wired).
  onDescribe = null,
}) {
  const [open, setOpen] = useState(false)
  const [scanState, setScanState] = useState('idle') // 'idle' | 'loading' | 'error'
  const [scanError, setScanError] = useState('')
  const [candidates, setCandidates] = useState(null) // null = closed, [] = scanned/none new, array = found
  const [checked, setChecked] = useState(new Set())
  const [descBusy, setDescBusy] = useState(null)   // refMod id being described
  const [descError, setDescError] = useState({})    // id -> message

  const active = (id) => activeIds.includes(id)

  const patch = (id, changes) => onSaveRefMods?.(refMods.map(r => r.id === id ? { ...r, ...changes } : r))
  const add = () => onSaveRefMods?.([...refMods, { id: generateId(), name: '', note: '', description: '', role: 'subject_identity', file: '', strength: 1 }])
  // A role that cannot speak drops the RefMod's voice link along with its picker.
  const changeRole = (id, role) => {
    patch(id, { role })
    if (!canHaveVoice(role) && audios.some(a => a.subjectRef === refModVoiceKey(id))) {
      onAudiosChange?.(assignVoice(audios, refModVoiceKey(id), ''))
    }
  }
  const remove = (id) => onSaveRefMods?.(refMods.filter(r => r.id !== id))

  // File pick -> bounded JPEG -> vision description -> into the editable "Visible
  // look" box (never saved silently over an existing text without the user seeing
  // it: it lands in the textarea, which saves on every edit like the other fields,
  // so describing REPLACES the box — the old text is shown in the confirm).
  const describeFrom = async (r, file) => {
    if (!file || !onDescribe) return
    if ((r.description || '').trim() && typeof window !== 'undefined'
      && !window.confirm('Replace the current visible look with a description of this image?')) return
    setDescBusy(r.id); setDescError(e => ({ ...e, [r.id]: '' }))
    try {
      const { base64, mediaType } = await shrinkToJpeg(file)
      const text = await onDescribe(base64, mediaType, r)
      patch(r.id, { description: text })
    } catch (e) {
      setDescError(m => ({ ...m, [r.id]: e?.message || 'Could not describe the image.' }))
    } finally {
      setDescBusy(null)
    }
  }

  const runScan = async () => {
    setScanState('loading'); setScanError('')
    try {
      const files = await fetchComfyRefModFiles(comfyUrl)
      const existing = new Set(refMods.map(r => normalizeRefModFile(r.file)).filter(Boolean))
      const fresh = files.filter(f => !existing.has(normalizeRefModFile(f)))
      setCandidates(fresh)
      setChecked(new Set())
      setScanState('idle')
    } catch (e) {
      setScanState('error'); setScanError(e.message)
    }
  }

  const toggleChecked = (f) => setChecked(s => {
    const n = new Set(s)
    n.has(f) ? n.delete(f) : n.add(f)
    return n
  })

  const importSelected = () => {
    const toAdd = candidates
      .filter(f => checked.has(f))
      .map(f => ({ id: generateId(), name: basename(f), note: '', description: '', role: 'subject_identity', file: f, strength: 1 }))
    onSaveRefMods?.([...refMods, ...toAdd])
    setCandidates(null)
  }

  return (
    <div className="mb-18">
      <label className="label-section">
        RefMods{' '}
        {hint ? <span className="label-aside-regular">{hint}</span> : <Hint>Activate the RefMods this generation loads — they have no trigger word; they load purely via file + strength.</Hint>}
      </label>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        {refMods.map(r => {
          const showSubject = active(r.id) && onSubjectChange
          const speaker = onAudiosChange && voiceSubjects.find(v => v.key === refModVoiceKey(r.id))
          return (
            <div key={r.id} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <button type="button" onClick={() => onToggle?.(r.id)} disabled={!editable}
                title={`${r.file || '(no ComfyUI file set yet)'}${r.note ? ` — ${r.note}` : ''}`}
                style={{ ...btn(active(r.id)), opacity: r.file.trim() ? 1 : 0.5 }}>
                {r.name.trim() || basename(r.file) || 'unnamed'}
              </button>
              {showSubject && (
                <input
                  type="text"
                  value={subjects[r.id] || ''}
                  onChange={e => onSubjectChange(r.id, e.target.value)}
                  disabled={!editable}
                  placeholder="which character/subject?"
                  title="Name of the character or subject this RefMod's note describes — only needed once more than one is relevant at the same time"
                  className="field field-short"
                />
              )}
              {speaker && (audios.length ? (
                <select
                  className="field field-short" disabled={!editable} aria-label={`Voice of ${speaker.label}`}
                  title={`Voice of ${speaker.label}`}
                  value={audios.find(a => a.subjectRef === speaker.key)?.id || ''}
                  onChange={e => onAudiosChange(assignVoice(audios, speaker.key, e.target.value))}
                >
                  <option value="">— no voice —</option>
                  {audios.map((a, i) => <option key={a.id} value={a.id}>Audio {i + 1} · {a.fileName}</option>)}
                </select>
              ) : (
                <span className="note-sm">Voice: add a sample with + Voice first</span>
              ))}
            </div>
          )
        })}
        {refMods.length === 0 && (
          <span className="note">No RefMods yet.</span>
        )}
        <span aria-hidden="true" className="divider-v" />
        <button type="button" onClick={() => setOpen(v => !v)} className="btn">
          {open ? 'Done' : 'Manage'}
        </button>
      </div>

      {open && (
        <div style={{ marginTop: 10, background: 'var(--pe-rail)', border: '1px solid var(--pe-line)', borderRadius: 10, padding: '12px 14px' }}>
          <div style={{ fontSize: 13, color: 'var(--pe-ink-3)', marginBottom: 10, lineHeight: 1.5 }}>
            RefMods have no activation phrase or trigger word — they load purely via the ComfyUI file below
            at the given strength. "Visible look" is what the writer actually describes in the prompt (type
            it, or generate it once from an image); "What it represents" is a short label. Neither is ever
            inserted into the prompt as a token. The RefMod file itself is chosen by hand on ComfyUI's
            MiniMaxH3RefModsLoader node; the name here is for your own reference and to flag a file you've
            already imported when scanning.
          </div>
          {refMods.map(r => (
            <div key={r.id} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 10 }}>
              <div style={{ flex: '1 1 130px' }}>
                <label className="label-mini">Name</label>
                <input value={r.name} onChange={e => patch(r.id, { name: e.target.value })}
                  placeholder="e.g. Chrome Visor" className="field" />
              </div>
              <div style={{ flex: '1 1 200px' }}>
                <label className="label-mini">What it represents</label>
                <input value={r.note} onChange={e => patch(r.id, { note: e.target.value })}
                  placeholder="e.g. chrome visor helmet look — tells the writer what to describe" className="field" />
              </div>
              <div style={{ flex: '1 1 100%' }}>
                <label className="label-mini">
                  Visible look <span className="label-aside-regular">(what the writer describes — face, build, clothing, setting)</span>
                </label>
                <textarea value={r.description || ''} onChange={e => patch(r.id, { description: e.target.value })}
                  rows={3} spellCheck={false}
                  placeholder="e.g. a tall woman in a weathered black coat and wide-brimmed hat, pale scarred face… — without this the writer only knows the name and won't describe what is visible"
                  className="field" style={{ lineHeight: 1.45 }} />
                {onDescribe && (
                  <div style={{ marginTop: 4, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <label className="btn" style={{ display: 'inline-block', opacity: descBusy ? 0.6 : 1 }}>
                      {descBusy === r.id ? '👁 Describing…' : '👁 Describe from image'}
                      <input type="file" accept="image/*" disabled={descBusy !== null} className="hidden"
                        onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; describeFrom(r, f) }} />
                    </label>
                    <span style={{ fontSize: 12, color: 'var(--pe-ink-3)' }}>one-off — the image is not stored, only the text</span>
                    {descError[r.id] && <span style={{ fontSize: 12, color: 'var(--pe-danger)' }}>✗ {descError[r.id]}</span>}
                  </div>
                )}
              </div>
              <div style={{ flex: '1 1 100%', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <div className="col-wide">
                  <label className="label-mini">ComfyUI RefMod</label>
                  <input value={r.file || ''} onChange={e => patch(r.id, { file: e.target.value })}
                    placeholder="optional — name as ComfyUI's RefMod loader lists it" spellCheck={false}
                    title="Name as ComfyUI's MiniMaxH3RefModsLoader lists it (no .safetensors extension) — used only to flag a file you've already imported."
                    className="field field-mono" />
                </div>
                <div style={{ width: 150 }}>
                  <label className="label-mini">Stands for</label>
                  <select value={r.role || 'subject_identity'} onChange={e => changeRole(r.id, e.target.value)}
                    title="What this RefMod is, as an H3 reference role — sets the role and preservation in the Ref2VA reference line"
                    className="field">
                    {REF_MOD_ROLE_IDS.map(id => <option key={id} value={id}>{MINIMAX_H3_REF_ROLES.find(x => x.id === id)?.label || id}</option>)}
                  </select>
                </div>
                <div style={{ width: 90 }}>
                  <label className="label-mini">Strength</label>
                  <input type="number" step="0.01" min="0" max="1" value={r.strength ?? 1}
                    onChange={e => patch(r.id, { strength: e.target.value === '' ? 1 : Number(e.target.value) })}
                    className="field" />
                </div>
              </div>
              <button type="button" onClick={() => remove(r.id)} className="btn btn-danger">✕</button>
            </div>
          ))}
          <div className="row-center">
            <button type="button" onClick={add} className="btn btn-accent">+ Add RefMod</button>
            {comfyUrl && (
              <button type="button" onClick={runScan} disabled={scanState === 'loading'}
                className="btn btn-accent">
                {scanState === 'loading' ? 'Scanning…' : '🔄 Load from ComfyUI'}
              </button>
            )}
          </div>
          {scanState === 'error' && (
            <div style={{ fontSize: 12.5, color: 'var(--pe-danger)', marginTop: 8 }}>{scanError}</div>
          )}

          {candidates !== null && (
            <div style={{ marginTop: 10, border: '1px solid var(--pe-line)', borderRadius: 8, padding: 10 }}>
              {candidates.length === 0 ? (
                <div className="note">
                  No new RefMod files found on ComfyUI — everything it reports is already in your library.
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span className="note-sm">{candidates.length} new file(s) found</span>
                    <button type="button" onClick={() => setChecked(checked.size ? new Set() : new Set(candidates))}
                      style={{ fontSize: 12, color: 'var(--pe-accent-ink)', background: 'none', border: 'none', cursor: 'pointer' }}>
                      {checked.size ? 'Select none' : 'Select all'}
                    </button>
                  </div>
                  <div style={{ maxHeight: 240, overflowY: 'auto' }}>
                    {candidates.map(f => {
                      const base = basename(f)
                      const similar = refMods.find(r => basename(r.file || '') === base)
                      return (
                        <label key={f} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0', fontSize: 13 }}>
                          <input type="checkbox" checked={checked.has(f)} onChange={() => toggleChecked(f)} />
                          <span style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>{f}</span>
                          {similar && (
                            <span style={{ color: 'var(--pe-ink-3)', fontSize: 11.5 }}>
                              ⚠ similar to existing "{similar.name || basename(similar.file) || 'unnamed'}"
                            </span>
                          )}
                        </label>
                      )
                    })}
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    <button type="button" onClick={importSelected} disabled={checked.size === 0}
                      className="btn btn-accent">
                      Import selected ({checked.size})
                    </button>
                    <button type="button" onClick={() => setCandidates(null)} className="btn">
                      Cancel
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
