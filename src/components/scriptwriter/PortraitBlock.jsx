import { btn } from '../../utils'
import { FRAME_TARGETS, PORTRAIT_DEFAULT_TARGET } from './shared'

// Portrait / establishing-still generator embedded in a cast or location card.
export default function PortraitBlock({
  entityKey: key,
  portraitDraft, setPortraitDraft, refForEntity, entityByKey, describeEntityRef, uploadPortrait,
  removeEntityRef, startPortrait, patchPortrait, generatePortraitPrompt, attachPortraitImage, captioning,
  copiedFrame, setCopiedFrame, picker, setPicker, attach, openPickerKey, loadPickerItems,
}) {
  const ref = refForEntity(key)
  const d = portraitDraft[key]
  const found = entityByKey(key)
  const isChar = found?.kind === 'character'
  const ck = `portrait:${key}`
  return (
    <div style={{ marginTop: 8, borderTop: '1px solid var(--pe-line-soft)', paddingTop: 8 }}>
      <div className="row-center">
        <span className="label-field" style={{ margin: 0 }}>{isChar ? 'Identity reference' : 'Location reference'}</span>
        {ref?.previewUrl && (
          <img src={ref.previewUrl} alt="" style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 5, border: '1px solid var(--pe-line)' }} />
        )}
        <span style={{ fontSize: 12.5, color: ref ? (ref.caption?.trim() ? 'var(--pe-ok)' : 'var(--pe-danger)') : 'var(--pe-ink-3)' }}>
          {ref ? (ref.generated ? '✓ generated' : '✓ uploaded') + (ref.caption?.trim() ? ' · described' : ' · ⚠ not described') : 'none — Upload a photo or Generate one'}
        </span>
        {ref && !ref.caption?.trim() && (
          <button onClick={() => describeEntityRef(key)} disabled={captioning}
            className="btn btn-sm btn-accent">
            {captioning ? 'Describing…' : '👁 Describe'}
          </button>
        )}
        <label className="btn btn-sm" style={{ display: 'inline-block' }}>
          {ref ? 'Replace' : 'Upload'}
          <input type="file" accept="image/*" hidden onChange={e => { uploadPortrait(key, e.target.files); e.target.value = '' }} />
        </label>
        {ref && <button onClick={() => removeEntityRef(key)} className="btn btn-sm">Remove</button>}
        {!d && <button onClick={() => startPortrait(key)} className="btn btn-sm btn-accent">
          {ref ? 'Regenerate' : 'Generate ' + (isChar ? 'portrait' : 'still')}
        </button>}
      </div>
      {d && (
        <div className="mt-8">
          <div className="row-center-tight">
            {FRAME_TARGETS.map(t => (
              <button key={t.id} onClick={() => patchPortrait(key, { target: t.id })} style={btn((d.target || PORTRAIT_DEFAULT_TARGET) === t.id)}>{t.label}</button>
            ))}
            <button onClick={() => generatePortraitPrompt(key)} disabled={d.loading}
              className="btn btn-sm btn-accent btn-tinted">
              {d.loading ? 'Writing…' : d.text ? 'Rewrite prompt' : 'Write prompt'}
            </button>
            <button onClick={() => setPortraitDraft(prev => { const n = { ...prev }; delete n[key]; return n })} className="btn btn-sm">Close</button>
          </div>
          {d.error && <div style={{ fontSize: 12.5, color: 'var(--pe-danger)', marginBottom: 4 }}>{d.error}</div>}
          {d.text && (
            <>
              <textarea value={d.text} onChange={e => patchPortrait(key, { text: e.target.value })} spellCheck={false}
                rows={Math.max(3, Math.ceil(d.text.length / 80))}
                style={{ width: '100%', boxSizing: 'border-box', background: 'var(--pe-rail)', border: '1px solid var(--pe-line)', borderRadius: 8, padding: '8px 10px', fontSize: 13, lineHeight: 1.6, color: 'var(--pe-accent-ink)', fontFamily: 'var(--pe-mono)', resize: 'vertical', outline: 'none' }} />
              <div className="row-wrap-mt4">
                <button onClick={() => {
                  navigator.clipboard.writeText(d.text)
                  setCopiedFrame(ck)
                  setTimeout(() => setCopiedFrame(null), 2000)
                }} className="btn btn-sm">
                  {copiedFrame === ck ? '✓' : 'Copy'}
                </button>
                <button onClick={() => openPickerKey(ck)} className="btn btn-sm" style={{ ...(picker.key === ck ? { color: 'var(--pe-accent-ink)', borderColor: 'var(--pe-accent-line)' } : {}) }}>
                  ＋ Attach render
                </button>
              </div>
            </>
          )}
          {attach.key === ck && attach.state === 'fetching' && <div className="note-sm-below">Fetching image…</div>}
          {attach.key === ck && attach.state === 'error' && <div style={{ fontSize: 12.5, color: 'var(--pe-danger)', marginTop: 6 }}>{attach.error}</div>}
          {picker.key === ck && (
            <div style={{ marginTop: 8, padding: 10, background: 'var(--pe-rail)', border: '1px solid var(--pe-line)', borderRadius: 8 }}>
              <div className="row-center-mb">
                <span className="note-sm">
                  {picker.loading ? 'Loading recent ComfyUI outputs…' : `${picker.items.length} recent output${picker.items.length === 1 ? '' : 's'} · newest first`}
                </span>
                <button onClick={() => loadPickerItems(ck)} disabled={picker.loading} className="btn btn-sm">Refresh</button>
                <button onClick={() => setPicker({ key: null, loading: false, error: '', items: [] })} className="btn btn-sm" style={{ marginLeft: 'auto' }}>Close</button>
              </div>
              {picker.error && <div style={{ fontSize: 12.5, color: 'var(--pe-danger)', marginBottom: 6 }}>{picker.error}</div>}
              {picker.items.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))', gap: 6, maxHeight: 280, overflowY: 'auto' }}>
                  {picker.items.map((it, ii) => (
                    <img key={ii} src={it.viewUrl} loading="lazy" alt={it.filename}
                      onClick={() => attachPortraitImage(key, it)}
                      style={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 6, border: '1px solid var(--pe-line)', cursor: 'pointer', background: 'var(--pe-surface)' }} />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
