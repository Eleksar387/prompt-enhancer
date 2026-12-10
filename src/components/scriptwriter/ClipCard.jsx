import { btn } from '../../utils'
import { chainPlan, CHAIN_MAX_SECONDS } from '../../chainTiming'
import InsertBar from './InsertBar'
import ClipReferences from './ClipReferences'
import ClipVoices from './ClipVoices'
import FramePrompts from './FramePrompts'
import { H3_DURATIONS, LTX_DURATIONS } from './shared'

// One clip (H3) / shot (LTX) of the Director's Cut, folded or expanded.
export default function ClipCard({ shot, si, view, cards, refs, voices, frames }) {
  const {
    phase, directorsCut, isH3, chainOn, shotBusy, promptBusy,
  } = view
  const {
    expandedShots, toggleShotExpanded, shotAnchors, updateShot, regenerateShot, mergeShots, removeShot,
    insertShot,
  } = cards
  const { framePrompts } = frames
  const expanded = expandedShots.has(si) || shotBusy === si
  return (
    <div>
      {phase === 'dircut' && <InsertBar idx={si} insertShot={insertShot} shotBusy={shotBusy} promptBusy={promptBusy} />}
      <div className="panel">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: expanded ? 10 : 0, flexWrap: 'wrap' }}>
        <button onClick={() => toggleShotExpanded(si)}
          title={expanded ? 'Collapse' : 'Expand'}
          style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 auto', minWidth: 0,
            background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', color: 'inherit', font: 'inherit' }}>
          <span style={{ fontSize: 11, color: 'var(--pe-ink-3)', flexShrink: 0, display: 'inline-block',
            transition: 'transform 0.15s', transform: expanded ? 'rotate(90deg)' : 'none' }}>▸</span>
          <span style={{ fontSize: 13.5, color: 'var(--pe-accent)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', flexShrink: 0 }}>
            {isH3 ? 'Clip' : 'Shot'} {shot.shot_number}
          </span>
          <span style={{ fontSize: 13, color: 'var(--pe-ink-3)', flexShrink: 0 }}>{shot.scene_title}</span>
          {isH3 && shot.shot_type && (
            <span style={{ fontSize: 11.5, color: 'var(--pe-accent-ink)', background: 'var(--pe-accent-bg)', border: '1px solid var(--pe-accent-line)', borderRadius: 4, padding: '1px 6px', flexShrink: 0 }}>{shot.shot_type}</span>
          )}
          {isH3 && shotAnchors(shot).length > 0 && (
            <span title={`${shotAnchors(shot).length} Timeline anchor(s) (Add Guide) pinned on this clip`}
              style={{ fontSize: 11.5, color: 'var(--pe-ink-3)', border: '1px solid var(--pe-line)', borderRadius: 4, padding: '1px 6px', flexShrink: 0 }}>
              🕐 {shotAnchors(shot).length}
            </span>
          )}
          {!expanded && (
            <span style={{ fontSize: 12, color: 'var(--pe-ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
              — {(isH3 ? shot.primary_beat : shot.visual_action) || 'no beat written yet'} · {shot.duration || (isH3 ? 7 : 4)}s
            </span>
          )}
        </button>
        {phase === 'dircut' && (
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            <button onClick={() => regenerateShot(si)} disabled={shotBusy !== null || promptBusy !== null}
              title={`Have the AI write a fresh version of this ${isH3 ? 'clip' : 'shot'}`}
              className="btn btn-sm btn-accent btn-tinted" style={{ cursor: (shotBusy !== null || promptBusy !== null) ? 'wait' : 'pointer' }}>
              {shotBusy === si ? '✦ Rewriting…' : '✦ Rewrite'}
            </button>
            {si < directorsCut.shots.length - 1 && (
              <button onClick={() => mergeShots(si)} disabled={shotBusy !== null || promptBusy !== null}
                title={`Combine this ${isH3 ? 'clip' : 'shot'} with the next one into a single clip`}
                className="btn btn-sm" style={{ cursor: (shotBusy !== null || promptBusy !== null) ? 'wait' : 'pointer' }}>
                {shotBusy === si ? '⇄ Merging…' : '⇄ Merge'}
              </button>
            )}
            <button onClick={() => removeShot(si)}
              disabled={directorsCut.shots.length <= 1 || shotBusy !== null || promptBusy !== null}
              title={directorsCut.shots.length <= 1 ? 'A film needs at least one clip' : `Remove this ${isH3 ? 'clip' : 'shot'}`}
              className="btn btn-sm btn-danger" style={{ cursor: (directorsCut.shots.length <= 1 || shotBusy !== null || promptBusy !== null) ? 'not-allowed' : 'pointer' }}>
              ✕
            </button>
          </div>
        )}
      </div>
      {expanded && <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, marginBottom: 10 }}>
        <div>
          <label className="label-field">Camera Framing</label>
          <input value={shot.camera_framing || ''} onChange={e => updateShot(si, 'camera_framing', e.target.value)}
            className="field" />
        </div>
        <div>
          <label className="label-field">Camera Movement</label>
          <input value={shot.camera_movement || ''} onChange={e => updateShot(si, 'camera_movement', e.target.value)}
            className="field" />
        </div>
      </div>
      {isH3 && (
        <div className="mb-10">
          <label className="label-field">Eyeline <span className="no-caps">(what they look at + whether it is in frame)</span></label>
          <input value={shot.eyeline || ''} onChange={e => updateShot(si, 'eyeline', e.target.value)}
            className="field" />
        </div>
      )}
      <div className="mb-10">
        <label className="label-field">Lighting / Mood</label>
        <input value={shot.lighting_mood || ''} onChange={e => updateShot(si, 'lighting_mood', e.target.value)}
          className="field" />
      </div>
      <div className="mb-10">
        <label className="label-field">{isH3 ? 'Primary beat' : 'Visual Action'}</label>
        <textarea
          value={isH3 ? (shot.primary_beat || '') : (shot.visual_action || '')}
          onChange={e => updateShot(si, isH3 ? 'primary_beat' : 'visual_action', e.target.value)} rows={2}
          className="field" />
      </div>

      {/* Duration */}
      <div className="mb-10">
        <label className="label-field">Duration</label>
        <div className="row-wrap">
          {(isH3 ? H3_DURATIONS.filter(s => !chainOn || s <= CHAIN_MAX_SECONDS) : LTX_DURATIONS).map(s => (
            <button key={s} onClick={() => updateShot(si, 'duration', s)}
              style={btn(shot.duration === s || (!shot.duration && s === (isH3 ? 7 : 4)))}>
              {s}s
            </button>
          ))}
        </div>
      </div>

      {isH3 && chainOn && (() => {
        const plan = chainPlan(directorsCut.shots, si)
        return (
          <div className="mb-10">
            <div style={{ fontSize: 12.5, color: 'var(--pe-ink-3)', marginBottom: 6 }}>
              {plan.continues ? '↪ Continues the previous clip' : '✂ Starts a new chain (clean cut)'}
              {` · generates ${plan.lengthFrames} frames (${plan.lengthSec} s)`}
            </div>
            <label className="label-field">End state <span className="no-caps">(where the next clip picks up)</span></label>
            <input value={shot.end_state || ''} onChange={e => updateShot(si, 'end_state', e.target.value)}
              className="field" />
          </div>
        )
      })()}

      {/* H3: which references phase 3 will attach to this clip */}
      {isH3 && <ClipReferences shot={shot} si={si} view={view} refs={refs} />}

      {/* H3: which voice-timbre reference(s) — up to 2 (Audio 1 / Audio 2) —
          this clip carries. Only relevant when the clip has dialogue and at
          least one bible character has a linked voice sample. */}
      {isH3 && <ClipVoices shot={shot} si={si} view={view} voices={voices} />}

      {/* Frame image prompts — LTX interpolation frames only */}
      {!isH3 && framePrompts[si] && <FramePrompts shot={shot} si={si} frames={frames} />}
      </>}
      </div>
    </div>
  )
}
