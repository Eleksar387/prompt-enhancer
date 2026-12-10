import { btn } from '../../utils'
import { FRAME_KEYS, FRAME_LABELS, FRAME_TARGETS } from './shared'

// LTX only: the first / mid / last still-image prompts of one shot, with their attached renders.
export default function FramePrompts({ shot, si, frames }) {
  const {
    framePrompts, setFrameTarget, generateFramePrompt, editFramePrompt, removeFrameImage, openPicker,
    attachImage, loadPickerItems, picker, setPicker, attach, copiedFrame, setCopiedFrame,
  } = frames
  return (
                   <div style={{ marginTop: 4, borderTop: '1px solid var(--pe-line-soft)', paddingTop: 12 }}>
                     <label className="label-field">Frame Image Prompts</label>
                     {FRAME_KEYS.map(fk => {
                       const fp = framePrompts[si].frames[fk]
                       const ck = `${si}-${fk}`
                       return (
                         <div key={fk} style={{ marginBottom: 12 }}>
                           <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 5 }}>
                             <span style={{ fontSize: 13, color: 'var(--pe-accent-ink)', fontWeight: 600, minWidth: 72 }}>
                               {FRAME_LABELS[fk]}
                             </span>
                             {FRAME_TARGETS.map(t => (
                               <button key={t.id} onClick={() => setFrameTarget(si, fk, t.id)}
                                 style={btn(fp.target === t.id)}>{t.label}</button>
                             ))}
                             <button onClick={() => generateFramePrompt(si, fk)} disabled={fp.loading}
                               style={{
                                 marginLeft: 'auto', padding: '4px 12px', borderRadius: 6,
                                 border: `1px solid ${fp.loading ? 'var(--pe-line)' : 'var(--pe-accent-line)'}`,
                                 background: fp.loading ? 'var(--pe-line-soft)' : 'var(--pe-accent-bg)',
                                 color: fp.loading ? 'var(--pe-ink-3)' : 'var(--pe-accent-ink)',
                                 fontSize: 13, fontWeight: 600,
                                 cursor: fp.loading ? 'not-allowed' : 'pointer',
                               }}>
                               {fp.loading ? 'Generating…' : fp.text ? 'Regenerate' : 'Generate'}
                             </button>
                             {fp.text && !fp.loading && (
                               <button onClick={() => {
                                 navigator.clipboard.writeText(fp.text)
                                 setCopiedFrame(ck)
                                 setTimeout(() => setCopiedFrame(null), 2000)
                               }}
                                 style={{
                                   padding: '4px 10px', borderRadius: 6, border: '1px solid var(--pe-line)',
                                   background: copiedFrame === ck ? 'var(--pe-ok-bg)' : 'var(--pe-surface)',
                                   color: copiedFrame === ck ? 'var(--pe-ok)' : 'var(--pe-ink-3)', fontSize: 13, cursor: 'pointer',
                                 }}>
                                 {copiedFrame === ck ? '✓' : 'Copy'}
                               </button>
                             )}
                             {fp.text && !fp.loading && (
                               <button onClick={() => openPicker(si, fk)}
                                 title="Pick a rendered image from ComfyUI's recent outputs and attach it to this frame."
                                 style={{
                                   padding: '4px 10px', borderRadius: 6, border: '1px solid var(--pe-line)',
                                   background: picker.key === ck ? 'var(--pe-accent-bg)' : 'var(--pe-surface)',
                                   color: picker.key === ck ? 'var(--pe-accent-ink)' : 'var(--pe-ink-3)',
                                   fontSize: 13, cursor: 'pointer',
                                 }}>
                                 {fp.image ? '🖼 Change image' : '＋ Attach image'}
                               </button>
                             )}
                           </div>
                           {fp.error && <div style={{ fontSize: 13.5, color: 'var(--pe-danger)', marginBottom: 4 }}>{fp.error}</div>}
                           {fp.text && (
                             <textarea value={fp.text} onChange={e => editFramePrompt(si, fk, e.target.value)}
                               rows={Math.max(3, Math.ceil(fp.text.length / 80))} spellCheck={false}
                               style={{
                                 width: '100%', boxSizing: 'border-box', background: 'var(--pe-rail)',
                                 border: '1px solid var(--pe-line)', borderRadius: 8, padding: '10px 12px',
                                 fontSize: 13.5, lineHeight: 1.7, color: 'var(--pe-accent-ink)',
                                 fontFamily: 'var(--pe-mono)', resize: 'vertical', outline: 'none',
                                 transition: 'border-color 0.15s',
                               }}
    />
                           )}

                           {fp.image && (
                             <div className="mt-8">
                               <img src={`data:${fp.image.mediaType};base64,${fp.image.b64}`} alt={`${FRAME_LABELS[fk]} render`}
                                 style={{ maxWidth: '100%', maxHeight: 360, borderRadius: 8, border: '1px solid var(--pe-line)', display: 'block' }} />
                               <div style={{ display: 'flex', gap: 8, marginTop: 5, alignItems: 'center', flexWrap: 'wrap' }}>
                                 <span style={{ fontSize: 12, color: 'var(--pe-ink-3)' }}>
                                   {fp.image.width}×{fp.image.height} · {fp.image.source?.filename}
                                 </span>
                                 <button onClick={() => openPicker(si, fk)} className="btn btn-sm">Replace</button>
                                 <a href={`data:${fp.image.mediaType};base64,${fp.image.b64}`}
                                   download={fp.image.source?.filename || `shot${shot.shot_number}-${fk}.jpg`}
                                   className="btn btn-sm" style={{ textDecoration: 'none' }}>Download</a>
                                 <button onClick={() => removeFrameImage(si, fk)} className="btn btn-sm btn-danger">Remove</button>
                               </div>
                             </div>
                           )}

                           {attach.key === ck && attach.state === 'fetching' && (
                             <div style={{ fontSize: 13, color: 'var(--pe-ink-3)', marginTop: 6 }}>Fetching image…</div>
                           )}
                           {attach.key === ck && attach.state === 'error' && (
                             <div className="error-line">{attach.error}</div>
                           )}

                           {picker.key === ck && (
                             <div style={{ marginTop: 8, padding: 10, background: 'var(--pe-rail)', border: '1px solid var(--pe-line)', borderRadius: 8 }}>
                               <div className="row-center-mb">
                                 <span className="note-sm">
                                   {picker.loading ? 'Loading recent ComfyUI outputs…'
                                     : `${picker.items.length} recent output${picker.items.length === 1 ? '' : 's'} · newest first`}
                                 </span>
                                 <button onClick={() => loadPickerItems(ck)} disabled={picker.loading} className="btn btn-sm">Refresh</button>
                                 <button onClick={() => setPicker({ key: null, loading: false, error: '', items: [] })} className="btn btn-sm" style={{ marginLeft: 'auto' }}>Close</button>
                               </div>
                               {picker.error && <div style={{ fontSize: 13, color: 'var(--pe-danger)', marginBottom: 6 }}>{picker.error}</div>}
                               {picker.items.length > 0 && (
                                 <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 6, maxHeight: 320, overflowY: 'auto' }}>
                                   {picker.items.map((it, ii) => (
                                     <img key={ii} src={it.viewUrl} loading="lazy" alt={it.filename}
                                       title={`${it.filename}${it.subfolder ? ` (${it.subfolder})` : ''}${it.type === 'temp' ? ' · preview' : ''}`}
                                       onClick={() => attachImage(si, fk, it)}
                                       style={{
                                         width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 6,
                                         border: '1px solid var(--pe-line)', cursor: 'pointer', background: 'var(--pe-surface)',
                                       }} />
                                   ))}
                                 </div>
                               )}
                             </div>
                           )}
                         </div>
                       )
                     })}
                   </div>
  )
}
