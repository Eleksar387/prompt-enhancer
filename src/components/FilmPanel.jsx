import { comfyViewUrl } from '../comfy'
import { useState, useRef, useCallback } from 'react'
import Lightbox from './Lightbox'
import TakeCompare from './TakeCompare'
import { useVideoSource } from '../hooks/useVideoSource'
import { FilmHelpButton, FilmHelpBody } from './FilmHelp'
import { clipPlan, clipContinues, sendBlocker, chosenVideos, canDeleteTake, canDeleteClip, takeRendering, promptVersions, FILM_DRIFT_HINT_CLIPS, MAX_TAKES } from '../filmChain'
import { CHAIN_MIN_SECONDS, CHAIN_MAX_SECONDS, clampChainSeconds } from '../chainTiming'

const box = { marginTop: 24, padding: 16, border: '1px solid var(--pe-accent-line)', borderRadius: 10, display: 'flex', flexDirection: 'column', gap: 12 }

// A small preview that opens at full size on double-click or with the button.
// "nofullscreen" stops Chrome from also going fullscreen on that double-click;
// the full-size view has the fullscreen button.
function ZoomableVideo({ src, caption, loop, radius }) {
  const ref = useRef(null)
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  useVideoSource(ref, src)
  const zoom = (e) => {
    e.preventDefault()
    ref.current?.pause()
    setOpen(true)
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <video ref={ref} src={src} controls controlsList="nofullscreen" loop={loop} preload="metadata" onDoubleClick={zoom} title="Double-click for full size" style={{ width: '100%', borderRadius: radius }} />
      <button type="button" onClick={zoom} className="btn btn-sm" style={{ alignSelf: 'flex-end' }}>⤢ Full size</button>
      {open && <Lightbox video src={src} caption={caption} onClose={close} />}
    </div>
  )
}

// The iterative-film panel (MiniMax H3): film strip, the current clip's takes and
// the step to the next clip. State lives in hooks/useFilm.js.
export default function FilmPanel({ api, comfyUrl, takeCount, onTakeCount, writing, onNext, onStart, onOpen, onSelect, onReroll, refsChanged }) {
  const { film, films, index, busy, error, joined } = api
  const [help, setHelp] = useState(false)
  const [rerolling, setRerolling] = useState(false)
  const [comparing, setComparing] = useState(false)
  const reroll = async (take) => {
    setRerolling(true)
    try { await onReroll(take) } finally { setRerolling(false) }
  }
  const helpButton = <FilmHelpButton open={help} onToggle={() => setHelp((o) => !o)} />

  const picker = films.length > 0 && (
    <select value="" disabled={busy === 'delete'} onChange={(e) => e.target.value && onOpen(e.target.value)} className="field field-auto">
      <option value="">Open a saved film…</option>
      {films.filter((f) => f.id !== film?.id).map((f) => (
        <option key={f.id} value={f.id}>{f.title || `film ${f.id}`} · {f.clips.length} clip(s) · {new Date(f.ts).toLocaleDateString()}</option>
      ))}
    </select>
  )

  if (!film) {
    return (
      <div className="row-center" style={{ marginTop: 16 }}>
        <button onClick={onStart} className="btn btn-lg btn-accent">🎞 Start an iterative film</button>
        {picker}
        {helpButton}
        <span className="note-block">Write a clip, render it, keep a take, let the writer carry on from it.</span>
        {help && <div style={{ flexBasis: '100%' }}><FilmHelpBody /></div>}
      </div>
    )
  }

  const clip = film.clips[index]
  const plan = clipPlan(clip)
  const isLast = index === film.clips.length - 1
  const chained = film.clips.filter((c) => c.scene === clip.scene).length
  const blocker = sendBlocker(film, index)
  const pending = clip.takes.some(takeRendering)
  const deleting = busy === 'delete'
  const versions = promptVersions(clip.takes)
  const comparable = clip.takes.filter((t) => t.video).length > 1
  const clipLocked = deleting || !!busy || writing || !canDeleteClip(film)

  const askDeleteTake = (take, k) => {
    if (window.confirm(`Delete take ${k + 1} of clip ${index + 1}?\n\nIts video and latent are deleted from ComfyUI's output folder. This cannot be undone.`)) api.deleteTake(index, take.id)
  }
  const askDeleteClip = () => {
    const n = clip.takes.length
    if (!n || window.confirm(`Delete clip ${index + 1} and its ${n} take${n > 1 ? 's' : ''}?\n\nThe videos and latents are deleted from ComfyUI's output folder. This cannot be undone.`)) api.deleteClip()
  }

  return (
    <div style={box}>
      <div className="row-center" style={{ justifyContent: 'space-between' }}>
        <span className="label-strong">🎞 Film</span>
        <div className="row-center">
          {picker}
          {helpButton}
          <button onClick={api.close} disabled={deleting} className="btn btn-lg" title="Back to single clips. The film stays saved once it has a take.">Close film</button>
        </div>
      </div>

      {help && <FilmHelpBody />}

      <div className="row-center">
        <input value={film.title} onChange={(e) => api.patchFilm({ title: e.target.value })} placeholder="Film title" className="field" style={{ width: 200 }} />
        <input value={film.goal} onChange={(e) => api.patchFilm({ goal: e.target.value })} placeholder="Where is the film heading? (optional)" className="field" style={{ flex: 1, minWidth: 200 }} />
      </div>

      <div className="row-center">
        {film.clips.map((c, i) => (
          <button key={i} onClick={() => onSelect(i)}
            className={`btn btn-lg${i === index ? ' btn-accent' : ''}`} style={{ background: i === index ? 'var(--pe-rail)' : 'var(--pe-surface)' }}
            title={c.stale ? 'An earlier clip changed — this one no longer matches it.' : ''}>
            {i > 0 && c.pos === 1 ? '✂ ' : ''}Clip {i + 1}{c.stale ? ' ⚠' : c.chosen ? ' ✓' : ''}
          </button>
        ))}
      </div>

      <div className="row-center">
        <span className="note-block">{clipContinues(clip) ? '↪ continues without a cut' : '✂ opens a new scene'} · scene {clip.scene}</span>
        <label className="note-block">
          length{' '}
          <input type="number" min={CHAIN_MIN_SECONDS} max={CHAIN_MAX_SECONDS} value={clip.seconds}
            onChange={(e) => api.patchClip(index, { seconds: Math.max(1, Math.min(CHAIN_MAX_SECONDS, Number(e.target.value) || CHAIN_MIN_SECONDS)) })}
            onBlur={() => api.patchClip(index, { seconds: clampChainSeconds(clip.seconds) })}
            className="field" style={{ width: 64, padding: '3px 6px' }} />{' '}
          s ({plan.lengthFrames} frames rendered)
        </label>
        <label className="note-block">
          takes{' '}
          <select value={takeCount} onChange={(e) => onTakeCount(Number(e.target.value))} className="field field-auto" style={{ padding: '3px 6px' }}>
            {Array.from({ length: MAX_TAKES }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
          </select>
        </label>
      </div>
      <div className="note-block">1. ✦ Write clip {index + 1} (button below) → 2. check the prompt, change it with ✦ Refine if needed → 3. → ComfyUI renders the takes → 4. keep one. The Duration buttons above are ignored in a film.</div>
      {chained >= FILM_DRIFT_HINT_CLIPS && <div className="note-block">This scene is {chained} clips long. Long chains drift in face and colour — consider a new scene next.</div>}
      {refsChanged && <div className="error-text">The reference images differ from the ones this film started with.</div>}
      {blocker && <div className="error-text">{blocker}</div>}

      {index > 0 && (
        <div>
          <span className="label-strong">What happens next? (empty = the writer decides)</span>
          <textarea value={clip.direction} onChange={(e) => api.patchClip(index, { direction: e.target.value })} rows={2} className="field" />
        </div>
      )}

      {clip.takes.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          {clip.takes.map((t, k) => (
            <div key={t.id} style={{ width: 260, display: 'flex', flexDirection: 'column', gap: 6, padding: 8, borderRadius: 8, border: `1px solid ${clip.chosen === t.id ? 'var(--pe-ok)' : 'var(--pe-line)'}` }}>
              <span className="note-block">Take {k + 1} · Prompt {versions[k]} · seed {t.seed}</span>
              {t.video && deleting
                ? <span className="note-block">Deleting…</span>
                : t.video
                ? <ZoomableVideo src={comfyViewUrl(comfyUrl, t.preview || t.video)} caption={`Clip ${index + 1} · take ${k + 1}`} loop radius={6} />
                : t.error ? <span className="error-text">{t.error}</span> : <span className="note-block">Rendering in ComfyUI…</span>}
              {t.prompt && (() => {
                const locked = !!busy || rerolling || !!blocker
                return (
                  <button onClick={() => reroll(t)} disabled={locked} className="btn btn-lg"
                    title={blocker || "Render this take's prompt again as a new take with a new seed. References, voices and LoRAs are the ones loaded now."}>
                    🎲 New seed
                  </button>
                )
              })()}
              {!t.video && <button onClick={() => api.dropTake(index, t.id)} className="btn btn-lg">Remove from list</button>}
              {t.video && (
                <button onClick={() => api.choose(index, t.id)} disabled={!!busy || clip.chosen === t.id} className={`btn btn-lg${clip.chosen !== t.id ? ' btn-accent' : ''}`}>
                  {clip.chosen === t.id ? '✓ Kept' : 'Keep this take'}
                </button>
              )}
              {t.video && (() => {
                const locked = !!busy || !canDeleteTake(film, index, t.id)
                return (
                  <button onClick={() => askDeleteTake(t, k)} disabled={locked} className="btn btn-lg btn-danger"
                    title={canDeleteTake(film, index, t.id) ? 'Delete this take and its files' : 'This take is part of the film. Delete the later clips first.'}>
                    🗑 Delete
                  </button>
                )
              })()}
            </div>
          ))}
        </div>
      )}
      {comparable && (
        <div className="row-center">
          <button onClick={() => setComparing(true)} disabled={deleting} className="btn btn-lg">⇆ Compare takes</button>
          <span className="note-block">The same prompt letter means the same prompt text.</span>
        </div>
      )}
      {comparing && comparable && (
        <TakeCompare clip={clip} clipNumber={index + 1} comfyUrl={comfyUrl} busy={busy} error={error}
          onChoose={(id) => api.choose(index, id)} onClose={() => setComparing(false)} />
      )}
      {pending && <div className="row-center"><button onClick={api.collect} className="btn btn-lg">Check ComfyUI now</button><span className="note-block">Checked every 10 s. If nothing starts, look at the ComfyUI tab: it may be waiting for you to confirm a warning.</span></div>}
      {clip.takes.length > 0 && !pending && <div className="note-block">Not happy? 🎲 New seed renders a take's prompt again. To change the prompt, edit it and press → ComfyUI. New takes are added, none are lost.</div>}

      {clip.chosen && (
        <div>
          <span className="label-strong">What the kept clip shows {busy === 'seen' ? '(looking…)' : '(editable; the next prompt builds on it)'}</span>
          <textarea value={clip.seen} onChange={(e) => api.patchClip(index, { seen: e.target.value })} rows={4} className="field" />
          <div className="row-center-mt">
            <button onClick={() => api.lookAgain(index)} disabled={!!busy} className="btn btn-lg">👁 Look again</button>
            {isLast && <>
              <button onClick={() => onNext(true)} disabled={!!busy} className="btn btn-lg btn-accent">Next clip ↪ seamless</button>
              <button onClick={() => onNext(false)} disabled={!!busy} className="btn btn-lg btn-accent">Next clip ✂ new scene</button>
            </>}
          </div>
        </div>
      )}

      {isLast && film.clips.length > 1 && (
        <div className="row-center">
          <button onClick={askDeleteClip} disabled={clipLocked} className="btn btn-lg btn-danger">
            🗑 Delete clip {index + 1}
          </button>
          {pending && <span className="note-block">Wait for the takes that are still rendering, or remove them from the list.</span>}
        </div>
      )}

      {chosenVideos(film).length > 1 && (
        <div className="row-center">
          <button onClick={api.join} disabled={!!busy} className="btn btn-lg">{busy === 'join' ? 'Joining…' : '🎬 Preview the film so far'}</button>
          <span className="note-block">Preview at render size. For the final film use H3 Chain Upscale on h3_context_pe/film-{film.id}/scene-N.</span>
        </div>
      )}
      {joined && <ZoomableVideo src={comfyViewUrl(comfyUrl, joined)} caption="Film so far" radius={8} />}
      {error && <div className="error-text">{error}</div>}
    </div>
  )
}
