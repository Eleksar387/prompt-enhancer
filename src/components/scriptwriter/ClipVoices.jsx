import { MAX_VOICES_PER_SHOT } from './shared'

// H3: which voice-timbre reference(s) — up to 2 (Audio 1 / Audio 2) — one clip carries.
export default function ClipVoices({ shot, si, view, voices }) {
  const {
    phase, script, shotBusy, promptBusy,
  } = view
  const {
    voiceRefs, voicesForShot, shotDialogues, voiceName, toggleShotVoice, resetShotVoice,
  } = voices
  const scene = script?.scenes?.find(s => String(s.id) === String(shot.scene_id))
  const dialogues = shotDialogues(shot, scene)
  if (!dialogues.length) return null
  const candidates = (voiceRefs || []).filter(v => v.base64 && v.characterId)
  if (!candidates.length) return null
  const active = new Set(voicesForShot(shot, scene, dialogues).map(v => v.characterId).filter(Boolean))
  const pinned = Array.isArray(shot.voiceCharacterIds)
  const refsEditable = phase === 'dircut' || phase === 'done'
  const editable = refsEditable && shotBusy === null && promptBusy === null
  const nameOf = (id) => voiceName(id) || id
  return (
    <div style={{ marginBottom: 10, borderTop: '1px solid var(--pe-line-soft)', paddingTop: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
        <label className="label-field" style={{ marginBottom: 0 }}>Voice references for this clip</label>
        {refsEditable && pinned && (
          <button onClick={() => resetShotVoice(si)} disabled={!editable}
            style={{ fontSize: 11.5, color: 'var(--pe-ink-3)', background: 'none', border: '1px solid var(--pe-line)', borderRadius: 5, padding: '2px 7px', cursor: editable ? 'pointer' : 'not-allowed' }}>
            reset to auto
          </button>
        )}
        <span style={{ fontSize: 12, marginLeft: 'auto', color: active.size ? 'var(--pe-ok)' : 'var(--pe-ink-3)' }}>
          {active.size ? `${active.size} of 2 attached` : 'none'}
        </span>
      </div>
      {editable ? (
        <>
          <div className="row-wrap">
            {candidates.map((v, vi) => {
              const on = active.has(v.characterId)
              const atCap = !on && active.size >= MAX_VOICES_PER_SHOT
              return (
                <button key={vi} onClick={() => toggleShotVoice(si, v.characterId)} disabled={atCap}
                  title={on ? 'Attached — click to drop it' : atCap ? 'Two voices already attached — drop one first (H3 takes at most two)' : 'Not attached — click to add it to this clip'}
                  style={{
                    fontSize: 12, borderRadius: 4, padding: '2px 8px',
                    cursor: atCap ? 'not-allowed' : 'pointer',
                    border: `1px solid ${on ? 'var(--pe-accent-line)' : 'var(--pe-line)'}`,
                    background: on ? 'var(--pe-accent-bg)' : 'transparent',
                    color: atCap ? 'var(--pe-line)' : on ? 'var(--pe-accent-ink)' : 'var(--pe-ink-3)',
                    textDecoration: on ? 'none' : 'line-through',
                  }}>
                  {on ? '✓ ' : ''}{nameOf(v.characterId)}
                </button>
              )
            })}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--pe-ink-3)', marginTop: 6 }}>
            {pinned
              ? 'Pinned set — H3 takes at most two voice-timbre samples per clip (ref_audio_0 / ref_audio_1). Click a chip to change it, or “reset to auto”.'
              : 'Auto — resolved from who speaks in this clip’s dialogue. Click a chip to pin an exact set (max 2).'}
          </div>
          {phase === 'done' && (
            <div style={{ fontSize: 11.5, color: 'var(--pe-accent-ink)', marginTop: 4 }}>
              This clip’s prompt text above was written with the previous set — click 🔊 Attach/Update voice or ✦ Rewrite below to fold your change in.
            </div>
          )}
        </>
      ) : active.size ? (
        <div className="row-wrap">
          {[...active].map((id, vi) => (
            <span key={vi} style={{ fontSize: 12, color: 'var(--pe-accent-ink)', background: 'var(--pe-accent-bg)', border: '1px solid var(--pe-accent-line)', borderRadius: 4, padding: '2px 7px' }}>
              {nameOf(id)}
            </span>
          ))}
        </div>
      ) : (
        <div className="note-sm">
          None resolved — {candidates.length > MAX_VOICES_PER_SHOT ? 'more than two candidates speak in this clip; pin which two, or none' : 'multiple characters here have samples and none was auto-picked; pin one or two, or leave silent'}.
        </div>
      )}
    </div>
  )
}
