import { useState } from 'react'
import Hint from './Hint'
import { LORA_KINDS, normalizeLoraFile, loraHasFile } from '../loras'
import { btn } from '../utils'
import { generateId } from '../db'
import { fetchComfyLoraFiles } from '../comfy'

// Presentational LoRA panel, used by both the standalone workspace and the
// Scriptwriter. All state lives in the parent: the library (persisted, shared)
// and the per-generation active selection (saved with history and the queue).
//
// `kinds` narrows which library entries are offered as chips. The Scriptwriter
// passes ['style'], because there a character LoRA is bound to a cast member in
// the bible instead — one mechanism per question, so the two can't disagree.
//
// `subjects` (id → name) + `onSubjectChange` are the standalone-workspace
// equivalent of that bible binding: once a 'character'-kind LoRA is toggled
// active, a small inline field lets the user name who its trigger belongs to,
// so the writer isn't guessing when two character LoRAs are active at once.
// Both are optional — omitted, chips behave exactly as before.

const lbl = {
  fontSize: 13, fontWeight: 600, color: 'var(--pe-ink-2)', display: 'block',
  marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.05em',
}
const lblNote = { color: 'var(--pe-ink-3)', textTransform: 'none', letterSpacing: 0, fontWeight: 400 }
const field = (extra = {}) => ({
  background: 'var(--pe-surface)', border: '1px solid var(--pe-line)', borderRadius: 6,
  padding: '6px 10px', color: 'var(--pe-ink)', fontSize: 13, outline: 'none',
  fontFamily: 'inherit', boxSizing: 'border-box', ...extra,
})
const pill = (color, borderVar) => ({
  fontSize: 13, color, background: 'none', border: `1px solid var(${borderVar})`,
  borderRadius: 6, padding: '3px 10px', cursor: 'pointer',
})

const kindShort = (kind) => (LORA_KINDS.find(k => k.id === kind) || LORA_KINDS[0]).short

// Strips any subfolder (`\` or `/`) and extension, for "similar to existing" hints only.
const basename = (f) => (f || '').split(/[\\/]/).pop().replace(/\.[^.]+$/, '')

export default function LoraPanel({
  loras = [], activeIds = [], kinds = null, editable = true,
  onToggle, onSaveLoras, hint = '',
  subjects = {}, onSubjectChange,
  strengths = {}, onStrengthChange,
  comfyUrl = '',
  bare = false,   // inside a titled fold: no heading of its own
}) {
  const [open, setOpen] = useState(false)
  const [scanState, setScanState] = useState('idle') // 'idle' | 'loading' | 'error'
  const [scanError, setScanError] = useState('')
  const [candidates, setCandidates] = useState(null) // null = closed, [] = scanned/none new, array = found
  const [checked, setChecked] = useState(new Set())

  // 'general' (no person behind it) rides along wherever 'style' is offered.
  const allowed = kinds && (kinds.includes('style') ? [...new Set([...kinds, 'general'])] : kinds)
  const shown = allowed ? loras.filter(l => allowed.includes(l.kind)) : loras
  const hiddenCount = loras.length - shown.length
  const active = (id) => activeIds.includes(id)

  const patch = (id, changes) => onSaveLoras?.(loras.map(l => l.id === id ? { ...l, ...changes } : l))
  const newKind = allowed && !allowed.includes('character') ? 'general' : 'character'
  const add = () => onSaveLoras?.([...loras, { id: generateId(), name: '', trigger: '', kind: newKind, note: '', file: '', strength: 1 }])
  const remove = (id) => onSaveLoras?.(loras.filter(l => l.id !== id))

  // Dedupes against the FULL library (not `shown`) — the Scriptwriter's
  // instance filters `shown` to kind 'style', but an already-imported
  // 'character' LoRA must still count as "already in the library" here.
  const runScan = async () => {
    setScanState('loading'); setScanError('')
    try {
      const files = await fetchComfyLoraFiles(comfyUrl)
      const existing = new Set(loras.map(l => normalizeLoraFile(l.file)).filter(Boolean))
      const fresh = files.filter(f => !existing.has(normalizeLoraFile(f)))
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
      .map(f => ({ id: generateId(), name: basename(f), trigger: '', kind: newKind, note: '', file: f, strength: 1 }))
    onSaveLoras?.([...loras, ...toAdd])
    setCandidates(null)
  }

  return (
    <div style={{ marginBottom: 18 }}>
      {bare ? (
        <div style={{ ...lblNote, fontSize: 13, marginBottom: 8, lineHeight: 1.5 }}>Trigger words of the active LoRAs go into the prompt verbatim.</div>
      ) : (
        <label style={lbl}>
          LoRA Triggers{' '}
          {hint ? <span style={lblNote}>{hint}</span> : <Hint>Activate the LoRAs this generation uses — their trigger words go into the prompt verbatim.</Hint>}
        </label>
      )}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        {shown.map(l => {
          const showSubject = l.kind === 'character' && active(l.id) && onSubjectChange
          const showStrength = active(l.id) && loraHasFile(l) && onStrengthChange
          return (
            <div key={l.id} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <button type="button" onClick={() => onToggle?.(l.id)} disabled={!editable}
                title={`${l.trigger || '(no trigger yet)'}${l.note ? ` — ${l.note}` : ''}`}
                style={{ ...btn(active(l.id)), opacity: (l.trigger.trim() || (l.file || '').trim()) ? 1 : 0.5 }}>
                <span style={{ opacity: 0.6, marginRight: 5 }}>{kindShort(l.kind)}</span>
                {l.name.trim() || l.trigger.trim() || 'unnamed'}
              </button>
              {showSubject && (
                <input
                  type="text"
                  value={subjects[l.id] || ''}
                  onChange={e => onSubjectChange(l.id, e.target.value)}
                  disabled={!editable}
                  placeholder="which character?"
                  title="Name of the character this trigger belongs to — only needed once more than one character LoRA is active at the same time"
                  style={field({ fontSize: 11.5, padding: '3px 7px', width: 112 })}
                />
              )}
              {showStrength && (
                <input
                  type="number" step="0.05" min="-2" max="2"
                  value={strengths[l.id] ?? ''}
                  onChange={e => onStrengthChange(l.id, e.target.value)}
                  disabled={!editable}
                  placeholder={`strength ${l.strength ?? 1}`}
                  title={`Override this LoRA's strength for this generation only (library default: ${l.strength ?? 1}). Leave blank to use the default.`}
                  style={field({ fontSize: 11.5, padding: '3px 7px', width: 112 })}
                />
              )}
            </div>
          )
        })}
        {hiddenCount > 0 && (
          <span style={{ fontSize: 12, color: 'var(--pe-ink-3)', alignSelf: 'center' }}
            title="Character LoRAs are bound to a reference image / cast member in this view, not toggled here.">
            +{hiddenCount} character LoRA{hiddenCount > 1 ? 's' : ''} hidden here
          </span>
        )}
        {shown.length === 0 && (
          <span style={{ fontSize: 13, color: 'var(--pe-ink-3)' }}>
            No LoRAs yet{kinds ? ' of this kind' : ''}.
          </span>
        )}
        <span aria-hidden="true" style={{ width: 1, alignSelf: 'stretch', background: 'var(--pe-line)', margin: '0 4px' }} />
        <button type="button" onClick={() => setOpen(v => !v)} style={pill('var(--pe-ink-2)', '--pe-line')}>
          {open ? 'Done' : 'Manage'}
        </button>
      </div>

      {open && (
        <div style={{ marginTop: 10, background: 'var(--pe-rail)', border: '1px solid var(--pe-line)', borderRadius: 10, padding: '12px 14px' }}>
          <div style={{ fontSize: 13, color: 'var(--pe-ink-3)', marginBottom: 10, lineHeight: 1.5 }}>
            The trigger is the exact token the LoRA was trained with — it is copied into the prompt
            character for character, so spelling, spacing and capitalization all matter. The LoRA file
            itself is chosen in your ComfyUI workflow — or, with a file name below, loaded automatically by the bridge's PEClipLora nodes (up to 3 per clip).
          </div>
          <div style={{ fontSize: 12, color: 'var(--pe-ink-3)', marginBottom: 10 }}>
            Character = a person (bound to an image / cast member where those exist) · Style = whole-film look ·
            General = no person (e.g. a motion booster) — offered wherever Style is.
          </div>
          {loras.map(l => (
            <div key={l.id} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 10 }}>
              <div style={{ flex: '1 1 130px' }}>
                <label style={{ ...lbl, marginBottom: 4, fontSize: 12 }}>Name</label>
                <input value={l.name} onChange={e => patch(l.id, { name: e.target.value })}
                  placeholder="e.g. Anna" style={field({ width: '100%' })} />
              </div>
              <div style={{ flex: '1 1 170px' }}>
                <label style={{ ...lbl, marginBottom: 4, fontSize: 12 }}>Trigger</label>
                <input value={l.trigger} onChange={e => patch(l.id, { trigger: e.target.value })}
                  placeholder="e.g. ohwx woman" spellCheck={false}
                  style={field({ width: '100%', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' })} />
              </div>
              <div>
                <label style={{ ...lbl, marginBottom: 4, fontSize: 12 }}>Kind</label>
                <div style={{ display: 'flex', gap: 4 }}>
                  {LORA_KINDS.map(k => (
                    <button key={k.id} type="button" onClick={() => patch(l.id, { kind: k.id })}
                      style={{ ...btn(l.kind === k.id), padding: '5px 10px' }}>{k.label}</button>
                  ))}
                </div>
              </div>
              <div style={{ flex: '1 1 160px' }}>
                <label style={{ ...lbl, marginBottom: 4, fontSize: 12 }}>What it does</label>
                <input value={l.note} onChange={e => patch(l.id, { note: e.target.value })}
                  placeholder="e.g. my character Mara, red hair / film-grain look — sent to the writer to place the trigger" style={field({ width: '100%' })} />
              </div>
              <div style={{ flex: '1 1 100%', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 260px' }}>
                  <label style={{ ...lbl, marginBottom: 4, fontSize: 12 }}>ComfyUI file</label>
                  <input value={l.file || ''} onChange={e => patch(l.id, { file: e.target.value })}
                    placeholder="optional — e.g. MinimaxH3\my_lora.safetensors" spellCheck={false}
                    title="File name relative to models/loras (a bare name is also tried under MinimaxH3\\). Written to the export manifest; the bridge loads it per clip."
                    style={field({ width: '100%', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' })} />
                </div>
                <div style={{ width: 90 }}>
                  <label style={{ ...lbl, marginBottom: 4, fontSize: 12 }}>Strength</label>
                  <input type="number" step="0.05" min="-2" max="2" value={l.strength ?? 1}
                    onChange={e => patch(l.id, { strength: e.target.value === '' ? 1 : Number(e.target.value) })}
                    style={field({ width: '100%' })} />
                </div>
              </div>
              <button type="button" onClick={() => remove(l.id)} style={pill('var(--pe-danger)', '--pe-danger-line')}>✕</button>
            </div>
          ))}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" onClick={add} style={pill('var(--pe-accent-ink)', '--pe-accent-line')}>+ Add LoRA</button>
            {comfyUrl && (
              <button type="button" onClick={runScan} disabled={scanState === 'loading'}
                style={pill('var(--pe-accent-ink)', '--pe-accent-line')}>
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
                <div style={{ fontSize: 13, color: 'var(--pe-ink-3)' }}>
                  No new LoRA files found on ComfyUI — everything it reports is already in your library.
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span style={{ fontSize: 12.5, color: 'var(--pe-ink-3)' }}>{candidates.length} new file(s) found</span>
                    <button type="button" onClick={() => setChecked(checked.size ? new Set() : new Set(candidates))}
                      style={{ fontSize: 12, color: 'var(--pe-accent-ink)', background: 'none', border: 'none', cursor: 'pointer' }}>
                      {checked.size ? 'Select none' : 'Select all'}
                    </button>
                  </div>
                  <div style={{ maxHeight: 240, overflowY: 'auto' }}>
                    {candidates.map(f => {
                      const base = basename(f)
                      const similar = loras.find(l => basename(l.file || '') === base)
                      return (
                        <label key={f} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0', fontSize: 13 }}>
                          <input type="checkbox" checked={checked.has(f)} onChange={() => toggleChecked(f)} />
                          <span style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>{f}</span>
                          {similar && (
                            <span style={{ color: 'var(--pe-ink-3)', fontSize: 11.5 }}>
                              ⚠ similar to existing "{similar.name || similar.trigger || 'unnamed'}"
                            </span>
                          )}
                        </label>
                      )
                    })}
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    <button type="button" onClick={importSelected} disabled={checked.size === 0}
                      style={pill('var(--pe-accent-ink)', '--pe-accent-line')}>
                      Import selected ({checked.size})
                    </button>
                    <button type="button" onClick={() => setCandidates(null)} style={pill('var(--pe-ink-2)', '--pe-line')}>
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
