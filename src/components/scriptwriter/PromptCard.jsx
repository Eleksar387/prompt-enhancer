import { chainPlan, chainPlanStale } from '../../chainTiming'
import H3SyntaxBadge from '../H3SyntaxBadge'

// One finished clip prompt: header actions, text and its checks.
export default function PromptCard({ p, i, view, card }) {
  const {
    phase, script, directorsCut, isH3, chainOn, shotBusy, promptBusy,
  } = view
  const {
    expandedPrompts, togglePromptExpanded, copied, copyOne, editPrompt, regeneratePrompt,
    attachVoiceReference, voicesForShot, shotDialogues, shotRefs, virtualRefsFor, activeAnchorsForRefs,
  } = card
  const expanded = expandedPrompts.has(i) || p.loading || !!p.error
  return (
                     <div>
                       <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: expanded ? 6 : 0, gap: 10 }}>
                         <button onClick={() => togglePromptExpanded(i)}
                           title={expanded ? 'Collapse' : 'Expand'}
                           style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 auto', minWidth: 0,
                             background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', color: 'inherit', font: 'inherit' }}>
                           <span style={{ fontSize: 11, color: 'var(--pe-ink-3)', flexShrink: 0, display: 'inline-block',
                             transition: 'transform 0.15s', transform: expanded ? 'rotate(90deg)' : 'none' }}>▸</span>
                           <span style={{ fontSize: 13, color: 'var(--pe-accent)', textTransform: 'uppercase', letterSpacing: '0.5px', fontWeight: 600, flexShrink: 0 }}>Shot {p.shotNumber}</span>
                           <span style={{ fontSize: 13, color: 'var(--pe-ink-3)', flexShrink: 0 }}>{p.sceneTitle}</span>
                           {!expanded && p.text && (
                             <span style={{ fontSize: 12, color: 'var(--pe-ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
                               — {p.text.replace(/\s+/g, ' ').trim()}
                             </span>
                           )}
                         </button>
                         <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                           {p.usage && <span className="note">in {p.usage.input_tokens} · out {p.usage.output_tokens} tokens</span>}
                           {phase === 'done' && !p.loading && isH3 && directorsCut?.shots?.[i] && (() => {
                             const shot = directorsCut.shots[i]
                             const scene = script?.scenes?.find(s => String(s.id) === String(shot.scene_id))
                             const voices = voicesForShot(shot, scene, shotDialogues(shot, scene))
                             if (!voices.length) return null
                             const already = /audio\s*1/i.test(p.text || '')
                             const label = voices.map(v => v.speaker || v.fileName).join(' + ')
                             return (
                               <button onClick={() => attachVoiceReference(i)} disabled={promptBusy !== null || shotBusy !== null}
                                 title={`Attach ${voices.map(v => `"${v.fileName}"`).join(' + ')} as this clip's voice-timbre reference${voices.length > 1 ? 's' : ''} — a small targeted edit, the rest of the prompt is left exactly as is (unlike ✦ Rewrite)`}
                                 style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid var(--pe-line)', background: 'var(--pe-surface)', color: 'var(--pe-ink-2)', fontSize: 13, fontWeight: 600, cursor: (promptBusy !== null || shotBusy !== null) ? 'wait' : 'pointer' }}>
                                 {promptBusy === i ? '🔊 Attaching…' : already ? `🔊 Update voice (${label})` : `🔊 Attach voice (${label})`}
                               </button>
                             )
                           })()}
                           {phase === 'done' && !p.loading && directorsCut?.shots?.[i] && (
                             <button onClick={() => regeneratePrompt(i)} disabled={promptBusy !== null || shotBusy !== null}
                               title="Have the AI write a fresh prompt for this clip"
                               style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid var(--pe-accent-line)', background: 'var(--pe-accent-bg)', color: 'var(--pe-accent-ink)', fontSize: 13, fontWeight: 600, cursor: (promptBusy !== null || shotBusy !== null) ? 'wait' : 'pointer' }}>
                               {promptBusy === i ? '✦ Rewriting…' : '✦ Rewrite'}
                             </button>
                           )}
                           {p.text && !p.loading && (
                             <button onClick={() => copyOne(i)}
                               style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid var(--pe-line)', background: copied === i ? 'var(--pe-ok-bg)' : 'var(--pe-surface)', color: copied === i ? 'var(--pe-ok)' : 'var(--pe-ink-3)', fontSize: 13, cursor: 'pointer' }}>
                               {copied === i ? '✓ Copied' : 'Copy'}
                             </button>
                           )}
                         </div>
                       </div>
                       {expanded && <>
                       {p.loading && (
                         <div style={{ padding: '18px 20px', background: 'var(--pe-rail)', border: '1px solid var(--pe-line)', borderRadius: 10, fontSize: 13, color: 'var(--pe-ink-3)' }}>Generating…</div>
                       )}
                       {p.error && (
                         <div className="alert-danger">Error: {p.error}</div>
                       )}
                       {p.text && (
                         <textarea value={p.text} onChange={e => editPrompt(i, e.target.value)}
                           rows={Math.max(4, Math.ceil(p.text.length / 70))} spellCheck={false}
                           style={{ width: '100%', boxSizing: 'border-box', background: 'var(--pe-rail)', border: '1px solid var(--pe-line)', borderRadius: 10, padding: '18px 20px', fontSize: 13.5, lineHeight: 1.8, color: 'var(--pe-ink)', whiteSpace: 'pre-wrap', fontFamily: 'var(--pe-mono)', resize: 'vertical', outline: 'none', transition: 'border-color 0.15s' }}
    />
                       )}
                       {p.text && !p.loading && directorsCut?.shots?.[i]
                         && chainPlanStale(p.chain, chainOn ? chainPlan(directorsCut.shots, i) : null) && (
                         <div style={{ fontSize: 12.5, color: 'var(--pe-danger)', marginTop: 6 }}>
                           Written for a different chain position or length — ✦ Rewrite this clip.
                         </div>
                       )}
                       {isH3 && p.text && !p.loading && directorsCut?.shots?.[i] && (() => {
                         const shot = directorsCut.shots[i]
                         const scene = script?.scenes?.find(s => String(s.id) === String(shot.scene_id))
                         const refs = shotRefs(shot, scene)
                         // A pre-existing entry (saved before h3Mode was stamped
                         // on finalPrompts) has no p.h3Mode — fall back to the
                         // same signal buildH3ShotMessage itself uses (captioned
                         // references present -> Ref2VA, none -> T2VA).
                         const virtualRefs = virtualRefsFor(refs)
                         const mode = p.h3Mode || ((refs.length || virtualRefs.length) ? 'Ref2VA' : 'T2VA')
                         return <H3SyntaxBadge text={p.text} mode={mode} refImages={[...refs, ...virtualRefs.filter(l => l.tag === 'Subject').map(l => ({ role: l.role }))]} anchors={activeAnchorsForRefs(shot, refs).map(a => ({ ...a, atSeconds: a.atSeconds + (p.chain?.startSec || 0) }))} />
                       })()}
                       </>}
                     </div>
  )
}
