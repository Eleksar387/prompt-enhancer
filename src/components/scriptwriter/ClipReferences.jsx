import { refKey, refEntityName, roleLabel } from './shared'

// H3: which reference images phase 3 attaches to one clip (and their anchors).
export default function ClipReferences({ shot, si, view, refs }) {
  const {
    phase, script, shotBusy, promptBusy,
  } = view
  const {
    refImages, shotRefs, toggleShotRef, resetShotRefs, anchorFor, setShotAnchor,
  } = refs
  const characterNames = (ids) => (script?.characters || []).filter(c => (ids || []).includes(c.id)).map(c => c.name).join(', ')
  const scene = script?.scenes?.find(s => String(s.id) === String(shot.scene_id))
  const captioned = (refImages || []).filter(im => im.caption && im.caption.trim())
  const active = new Set(shotRefs(shot, scene).map(refKey))
  const pinned = Array.isArray(shot.refs)
  // Also editable on the finished Video-Prompts screen ('done') —
  // that's how a reference gets added/attached to a clip after the
  // fact, without navigating back to Director's Cut.
  const refsEditable = phase === 'dircut' || phase === 'done'
  const editable = refsEditable && shotBusy === null && promptBusy === null
  return (
    <div style={{ marginBottom: 10, borderTop: '1px solid var(--pe-line-soft)', paddingTop: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
        <label className="label-field" style={{ marginBottom: 0 }}>References attached to this clip</label>
        {refsEditable && pinned && (
          <button onClick={() => resetShotRefs(si)} disabled={!editable}
            style={{ fontSize: 11.5, color: 'var(--pe-ink-3)', background: 'none', border: '1px solid var(--pe-line)', borderRadius: 5, padding: '2px 7px', cursor: editable ? 'pointer' : 'not-allowed' }}>
            reset to auto
          </button>
        )}
        <span style={{ fontSize: 12, marginLeft: 'auto', color: active.size ? 'var(--pe-ok)' : 'var(--pe-ink-3)' }}>
          → MODE: {active.size ? 'Ref2VA' : 'T2VA'}
        </span>
      </div>
      {captioned.length === 0 ? (
        <div className="note-sm">
          No described references yet — add &amp; describe one for {characterNames(shot.characters) || 'this clip’s characters'} in Reference Images (left), or this clip runs as MODE: T2VA from the bible text.
        </div>
      ) : editable ? (
        <>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {captioned.map((im, ri) => {
              const on = active.has(refKey(im))
              const anchorSec = on ? anchorFor(shot, im) : undefined
              return (
                <span key={ri} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <button onClick={() => toggleShotRef(si, im)}
                    title={on ? 'Attached to this clip — click to drop it' : 'Not attached — click to add it to this clip'}
                    style={{
                      fontSize: 12, borderRadius: 4, padding: '2px 8px', cursor: 'pointer',
                      border: `1px solid ${on ? 'var(--pe-accent-line)' : 'var(--pe-line)'}`,
                      background: on ? 'var(--pe-accent-bg)' : 'transparent',
                      color: on ? 'var(--pe-accent-ink)' : 'var(--pe-ink-3)',
                      textDecoration: on ? 'none' : 'line-through',
                    }}>
                    {on ? '✓ ' : ''}{refEntityName(im, script) || im.note || im.fileName || roleLabel(im.role)} · {roleLabel(im.role)}
                  </button>
                  {on && (
                    <input type="number" min={0} max={shot.duration || 7} step={0.1}
                      value={anchorSec ?? ''} placeholder="not anchored"
                      title="Add Guide timeline anchor — the second inside this clip where this image's composition should be reached (optional; leave blank for a plain semantic reference)"
                      onChange={(e) => setShotAnchor(si, refKey(im), e.target.value === '' ? null : e.target.value)}
                      style={{
                        width: 76, fontSize: 11.5, borderRadius: 4, padding: '2px 5px',
                        border: `1px solid ${anchorSec != null ? 'var(--pe-accent-line)' : 'var(--pe-line)'}`,
                        background: 'var(--pe-bg-2)', color: 'var(--pe-ink)',
                      }} />
                  )}
                  {on && anchorSec != null && <span style={{ fontSize: 11, color: 'var(--pe-ink-3)' }}>s</span>}
                </span>
              )
            })}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--pe-ink-3)', marginTop: 6 }}>
            {pinned
              ? 'Pinned set — only the ticked references go into this clip. The Director pre-selects these (dropping e.g. a face reference where the face is hidden); click a chip to change it, or “reset to auto”.'
              : 'Auto — every described reference for this clip’s characters. Click a chip to pin an exact set.'}
            {' '}An attached reference can also be given an Add Guide timeline anchor (a second inside this clip) if your ComfyUI workflow uses chained Add Guide nodes — leave blank for a plain reference.
          </div>
          {(() => {
            const secs = captioned.filter(im => active.has(refKey(im))).map(im => anchorFor(shot, im)).filter(v => v != null)
            const dur = shot.duration || 7
            const warnings = []
            if (secs.some(s => s < 0 || s > dur)) warnings.push(`An anchor is outside this clip's 0–${dur}s duration.`)
            if (new Set(secs).size !== secs.length) warnings.push('Two anchors share the same time.')
            return warnings.length ? (
              <div style={{ fontSize: 11.5, color: 'var(--pe-warn)', marginTop: 4 }}>
                ⚠ {warnings.join(' ')}
              </div>
            ) : null
          })()}
          {phase === 'done' && (
            <div style={{ fontSize: 11.5, color: 'var(--pe-accent-ink)', marginTop: 4 }}>
              This clip’s prompt text above was written with the previous set — click ✦ Rewrite below to regenerate it with your change.
            </div>
          )}
        </>
      ) : active.size ? (
        <div className="row-wrap">
          {[...active].map((k, ri) => {
            const im = captioned.find(x => refKey(x) === k)
            if (!im) return null
            return (
              <span key={ri} style={{ fontSize: 12, color: 'var(--pe-accent-ink)', background: 'var(--pe-accent-bg)', border: '1px solid var(--pe-accent-line)', borderRadius: 4, padding: '2px 7px' }}>
                {refEntityName(im, script) || im.note || roleLabel(im.role)} · {roleLabel(im.role)}
              </span>
            )
          })}
        </div>
      ) : (
        <div className="note-sm">
          None — this clip runs as MODE: T2VA from the bible text.
        </div>
      )}
    </div>
  )
}
