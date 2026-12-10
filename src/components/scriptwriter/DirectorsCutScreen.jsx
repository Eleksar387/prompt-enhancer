import { unpackableScenes, packMaxFor } from '../../clipPacker'
import ClipCard from './ClipCard'
import InsertBar from './InsertBar'
import { FRAME_KEYS, PROMPT_TARGET_LABEL, aspectToken } from './shared'

// Phases 'dircut' / 'prompting' / 'done': the clip list. The finished prompts are
// passed in as children so they stay inside this wrapper.
export default function DirectorsCutScreen({ children, view, cards, refs, voices, frames, screen }) {
  const {
    phase, script, directorsCut, isH3, shotBusy, promptBusy,
  } = view
  const { insertShot } = cards
  const { refImages, shotRefs } = refs
  const { framePrompts } = frames
  const {
    comfyCfg, setComfyCfg, pacing, packLimit, promptTarget, aspectRatio, finalPrompts, setExpandedShots,
    scrollToRefImages, runPhase3, navigateTo, navBusy,
  } = screen
  return (
    <div>
               {framePrompts.some(fp => fp && FRAME_KEYS.some(k => fp.frames[k].text)) && (
                 <div className="panel" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                   <span className="label-field" style={{ margin: 0 }}>ComfyUI</span>
                   <input value={comfyCfg.url}
                     onChange={e => setComfyCfg({ ...comfyCfg, url: e.target.value })}
                     placeholder="http://127.0.0.1:8188"
                     className="field" style={{ width: 200 }}
      />
                   <span className="note-sm">
                     source for ＋ Attach image (needs --enable-cors-header)
                   </span>
                 </div>
               )}
               {/* Clip budget — what the packer did and which scenes are still split.
                   Computed live from the shots, so it stays right after a manual merge/insert. */}
               {isH3 && directorsCut.shots.length > 0 && (() => {
                 const shots = directorsCut.shots
                 const total = shots.reduce((a, s) => a + (Number(s.duration) || 0), 0)
                 const open = unpackableScenes(shots, { maxClip: packLimit(packMaxFor(pacing) || 15) })
                   .filter(r => r.reasons.length)
                 return (
                   <div className="panel" style={{ fontSize: 12.5, lineHeight: 1.5, color: 'var(--pe-ink-3)', background: 'var(--pe-rail)', borderColor: 'var(--pe-line)' }}>
                     {shots.length} clip{shots.length === 1 ? '' : 's'} · {total}s total · avg {(total / shots.length).toFixed(1)}s
                     {open.length > 0 && (
                       <div className="mt-4">
                         Still split into several clips (use ⇄ Merge to override):{' '}
                         {open.map(r => {
                           const sc = script?.scenes?.find(x => String(x.id) === String(r.sceneId))
                           return `${sc?.title || `scene ${r.sceneId}`} (${r.clips} clips, ${r.seconds}s — ${r.reasons.join('; ')})`
                         }).join(' · ')}
                       </div>
                     )}
                   </div>
                 )
               })()}
               {/* Reference status — tells the user whether clips will be Ref2VA or T2VA.
                   Two distinct "nothing will help" cases used to share one message
                   ("no described references") whether zero images were ever added or
                   some were added but never captioned — and pointed at a nonexistent
                   "Script screen" (the panel is always on screen, in column 2, just
                   possibly scrolled out of view — see refImagesPanelRef above). */}
               {isH3 && (() => {
                 const uploaded = (refImages || []).length
                 const capt = (refImages || []).filter(im => im.caption && im.caption.trim()).length
                 const sceneOf = (s) => script?.scenes?.find(x => String(x.id) === String(s.scene_id))
                 const ref2 = directorsCut.shots.filter(s => shotRefs(s, sceneOf(s)).length > 0).length
                 const total = directorsCut.shots.length
                 const tone = capt === 0 ? 'danger' : ref2 < total ? 'ink-3' : 'ok'
                 const msg = uploaded === 0
                   ? '⚠ No reference images yet — every clip generates as text-to-video (T2VA), so faces and locations will drift between clips. Add one in Reference Images, above the Story Idea box, for each recurring character/location.'
                   : capt === 0
                   ? `⚠ ${uploaded} reference image${uploaded === 1 ? '' : 's'} added but not yet described — every clip still generates as text-to-video (T2VA) until at least one is. Click "Describe images" in Reference Images to caption them now, or they'll be described automatically the next time you write/rewrite the script.`
                   : ref2 < total
                   ? `${ref2} of ${total} clips will generate with references (Ref2VA); the other ${total - ref2} run as T2VA.`
                   : `✓ All ${total} clips generate as Ref2VA from ${capt} described reference${capt === 1 ? '' : 's'}.`
                 return (
                   <div className="panel" style={{ fontSize: 12.5, lineHeight: 1.5, color: tone === 'danger' ? 'var(--pe-danger)' : tone === 'ok' ? 'var(--pe-ok)' : 'var(--pe-ink-3)', background: tone === 'danger' ? 'var(--pe-danger-bg)' : tone === 'ok' ? 'var(--pe-ok-bg)' : 'var(--pe-rail)', borderColor: tone === 'danger' ? 'var(--pe-danger-line)' : tone === 'ok' ? 'var(--pe-ok-bg)' : 'var(--pe-line)' }}>
                     {msg}
                     {capt === 0 && (
                       <button onClick={scrollToRefImages}
                         style={{ display: 'block', marginTop: 6, fontSize: 12, color: 'inherit', background: 'none', border: '1px solid currentColor', borderRadius: 5, padding: '2px 8px', cursor: 'pointer' }}>
                         ↑ Jump to Reference Images
                       </button>
                     )}
                   </div>
                 )
               })()}

               {directorsCut.shots.length > 1 && (
                 <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginBottom: 8 }}>
                   <button onClick={() => setExpandedShots(new Set(directorsCut.shots.map((_, i) => i)))} className="btn btn-sm">Expand all</button>
                   <button onClick={() => setExpandedShots(new Set())} className="btn btn-sm">Collapse all</button>
                 </div>
               )}
               {directorsCut.shots.map((shot, si) => (
                 <ClipCard key={si} shot={shot} si={si} view={view} cards={cards} refs={refs} voices={voices} frames={frames} />
               ))}
               {phase === 'dircut' && <InsertBar idx={directorsCut.shots.length} insertShot={insertShot} shotBusy={shotBusy} promptBusy={promptBusy} />}

               {/* Output model was chosen on the script screen */}
               <div className="panel" style={{ marginTop: 6, fontSize: 13, color: 'var(--pe-ink-3)' }}>
                 Output: <span style={{ color: 'var(--pe-accent-ink)', fontWeight: 600 }}>{PROMPT_TARGET_LABEL[promptTarget] || promptTarget}</span>
                 {` · ${aspectToken(aspectRatio)}`}
                 {isH3 && <> · Ref2VA where a clip has linked references, T2VA otherwise</>}
               </div>

               {phase === 'dircut' && (
                 <>
                   <button onClick={runPhase3} className="btn-primary" style={{ marginTop: 6 }}>
                     {finalPrompts.some(p => p.text && p.text.trim())
                       ? `↻ Re-generate all ${PROMPT_TARGET_LABEL[promptTarget] || 'Video'} Prompts`
                       : `→ Generate ${PROMPT_TARGET_LABEL[promptTarget] || 'Video'} Prompts`}
                   </button>
                   <div style={{ display: 'flex', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
                     <button onClick={() => navigateTo('script')} disabled={navBusy()} className="btn btn-lg">← Back to Script</button>
                     {finalPrompts.length > 0 && (
                       <button onClick={() => navigateTo('done')} disabled={navBusy()} className="btn btn-lg">→ Video Prompts (keep current)</button>
                     )}
                   </div>
                 </>
               )}
               {children}
    </div>
  )
}
