import { comfyViewUrl } from '../comfy'
import { useState, useRef, useCallback, useEffect } from 'react'
import Lightbox from './Lightbox'
import { FilmHelpButton, FilmHelpBody } from './FilmHelp'
import { clipPlan, clipContinues, sendBlocker, chosenVideos, canDeleteTake, canDeleteClip, takeRendering, FILM_DRIFT_HINT_CLIPS, MAX_TAKES } from '../filmChain'
import { CHAIN_MIN_SECONDS, CHAIN_MAX_SECONDS, clampChainSeconds } from '../chainTiming'

const box = { marginTop: 24, padding: 16, border: '1px solid var(--pe-accent-line)', borderRadius: 10, display: 'flex', flexDirection: 'column', gap: 12 }
const field = { width: '100%', boxSizing: 'border-box', background: 'var(--pe-surface)', border: '1px solid var(--pe-line)', borderRadius: 8, padding: '7px 10px', fontSize: 13.5, color: 'var(--pe-ink)', outline: 'none', fontFamily: 'inherit' }
const button = (primary, off) => ({ padding: '6px 14px', borderRadius: 8, border: `1px solid ${primary ? 'var(--pe-accent-line)' : 'var(--pe-line)'}`, background: 'var(--pe-surface)', color: off ? 'var(--pe-ink-3)' : primary ? 'var(--pe-accent-ink)' : 'var(--pe-ink-2)', fontSize: 13, fontWeight: primary ? 600 : 400, cursor: off ? 'not-allowed' : 'pointer' })
const label = { fontSize: 13, fontWeight: 600, color: 'var(--pe-ink-2)', display: 'block', marginBottom: 4 }
const note = { fontSize: 13, color: 'var(--pe-ink-3)', lineHeight: 1.5 }
const warn = { fontSize: 13, color: 'var(--pe-danger)' }
const row = { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }

// A small preview that opens at full size on double-click or with the button.
// "nofullscreen" stops Chrome from also going fullscreen on that double-click;
// the full-size view has the fullscreen button.
function ZoomableVideo({ src, caption, loop, radius }) {
  const ref = useRef(null)
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  // Let go of the file when the preview goes away: ComfyUI cannot delete a video
  // on Windows while it is still streaming it.
  useEffect(() => {
    const video = ref.current
    if (video.getAttribute('src') !== src) video.src = src
    return () => { video.removeAttribute('src'); video.load() }
  }, [src])
  const zoom = (e) => {
    e.preventDefault()
    ref.current?.pause()
    setOpen(true)
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <video ref={ref} src={src} controls controlsList="nofullscreen" loop={loop} preload="metadata" onDoubleClick={zoom} title="Double-click for full size" style={{ width: '100%', borderRadius: radius }} />
      <button type="button" onClick={zoom} style={{ ...button(false), alignSelf: 'flex-end', padding: '2px 10px', fontSize: 12 }}>⤢ Full size</button>
      {open && <Lightbox video src={src} caption={caption} onClose={close} />}
    </div>
  )
}

// The iterative-film panel (MiniMax H3): film strip, the current clip's takes and
// the step to the next clip. State lives in hooks/useFilm.js.
export default function FilmPanel({ api, comfyUrl, takeCount, onTakeCount, onWrite, writing, onNext, onStart, onOpen, onSelect, onReroll, refsChanged }) {
  const { film, films, index, busy, error, joined } = api
  const [help, setHelp] = useState(false)
  const [rerolling, setRerolling] = useState(false)
  const reroll = async (take) => {
    setRerolling(true)
    try { await onReroll(take) } finally { setRerolling(false) }
  }
  const helpButton = <FilmHelpButton open={help} onToggle={() => setHelp((o) => !o)} />

  const picker = films.length > 0 && (
    <select value="" disabled={busy === 'delete'} onChange={(e) => e.target.value && onOpen(e.target.value)} style={{ ...field, width: 'auto' }}>
      <option value="">Open a saved film…</option>
      {films.filter((f) => f.id !== film?.id).map((f) => (
        <option key={f.id} value={f.id}>{f.title || `film ${f.id}`} · {f.clips.length} clip(s) · {new Date(f.ts).toLocaleDateString()}</option>
      ))}
    </select>
  )

  if (!film) {
    return (
      <div style={{ ...row, marginTop: 16 }}>
        <button onClick={onStart} style={button(true)}>🎞 Start an iterative film</button>
        {picker}
        {helpButton}
        <span style={note}>Write a clip, render it, keep a take, let the writer carry on from it.</span>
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
      <div style={{ ...row, justifyContent: 'space-between' }}>
        <span style={label}>🎞 Film</span>
        <div style={row}>
          {picker}
          {helpButton}
          <button onClick={api.close} disabled={deleting} style={button(false, deleting)} title="Back to single clips. The film stays saved once it has a take.">Close film</button>
        </div>
      </div>

      {help && <FilmHelpBody />}

      <div style={row}>
        <input value={film.title} onChange={(e) => api.patchFilm({ title: e.target.value })} placeholder="Film title" style={{ ...field, width: 200 }} />
        <input value={film.goal} onChange={(e) => api.patchFilm({ goal: e.target.value })} placeholder="Where is the film heading? (optional)" style={{ ...field, flex: 1, minWidth: 200 }} />
      </div>

      <div style={row}>
        {film.clips.map((c, i) => (
          <button key={i} onClick={() => onSelect(i)}
            style={{ ...button(i === index), background: i === index ? 'var(--pe-rail)' : 'var(--pe-surface)' }}
            title={c.stale ? 'An earlier clip changed — this one no longer matches it.' : ''}>
            {i > 0 && c.pos === 1 ? '✂ ' : ''}Clip {i + 1}{c.stale ? ' ⚠' : c.chosen ? ' ✓' : ''}
          </button>
        ))}
      </div>

      <div style={row}>
        <span style={note}>{clipContinues(clip) ? '↪ continues without a cut' : '✂ opens a new scene'} · scene {clip.scene}</span>
        <label style={note}>
          length{' '}
          <input type="number" min={CHAIN_MIN_SECONDS} max={CHAIN_MAX_SECONDS} value={clip.seconds}
            onChange={(e) => api.patchClip(index, { seconds: Math.max(1, Math.min(CHAIN_MAX_SECONDS, Number(e.target.value) || CHAIN_MIN_SECONDS)) })}
            onBlur={() => api.patchClip(index, { seconds: clampChainSeconds(clip.seconds) })}
            style={{ ...field, width: 64, padding: '3px 6px' }} />{' '}
          s ({plan.lengthFrames} frames rendered)
        </label>
        <label style={note}>
          takes{' '}
          <select value={takeCount} onChange={(e) => onTakeCount(Number(e.target.value))} style={{ ...field, width: 'auto', padding: '3px 6px' }}>
            {Array.from({ length: MAX_TAKES }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
          </select>
        </label>
      </div>
      <div style={note}>The Duration buttons above are ignored in a film. Write the prompt, check it, then press → ComfyUI on it.</div>
      {chained >= FILM_DRIFT_HINT_CLIPS && <div style={note}>This scene is {chained} clips long. Long chains drift in face and colour — consider a new scene next.</div>}
      {refsChanged && <div style={warn}>The reference images differ from the ones this film started with.</div>}
      {blocker && <div style={warn}>{blocker}</div>}

      {index > 0 && (
        <div>
          <span style={label}>What happens next? (empty = the writer decides)</span>
          <textarea value={clip.direction} onChange={(e) => api.patchClip(index, { direction: e.target.value })} rows={2} style={{ ...field, resize: 'vertical' }} />
          <div style={{ ...row, marginTop: 8 }}>
            <button onClick={onWrite} disabled={writing || busy === 'seen'} style={button(true, writing || busy === 'seen')}>
              {writing ? 'Writing…' : busy === 'seen' ? 'Looking at the last clip…' : `✦ Write clip ${index + 1}`}
            </button>
          </div>
        </div>
      )}

      {clip.takes.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          {clip.takes.map((t, k) => (
            <div key={t.id} style={{ width: 260, display: 'flex', flexDirection: 'column', gap: 6, padding: 8, borderRadius: 8, border: `1px solid ${clip.chosen === t.id ? 'var(--pe-ok)' : 'var(--pe-line)'}` }}>
              <span style={note}>Take {k + 1} · seed {t.seed}</span>
              {t.video && deleting
                ? <span style={note}>Deleting…</span>
                : t.video
                ? <ZoomableVideo src={comfyViewUrl(comfyUrl, t.preview || t.video)} caption={`Clip ${index + 1} · take ${k + 1}`} loop radius={6} />
                : t.error ? <span style={warn}>{t.error}</span> : <span style={note}>Rendering in ComfyUI…</span>}
              {t.prompt && (() => {
                const locked = !!busy || rerolling || !!blocker
                return (
                  <button onClick={() => reroll(t)} disabled={locked} style={button(false, locked)}
                    title={blocker || "Render this take's prompt again as a new take with a new seed. References, voices and LoRAs are the ones loaded now."}>
                    🎲 New seed
                  </button>
                )
              })()}
              {!t.video && <button onClick={() => api.dropTake(index, t.id)} style={button(false)}>Remove from list</button>}
              {t.video && (
                <button onClick={() => api.choose(index, t.id)} disabled={!!busy || clip.chosen === t.id} style={button(clip.chosen !== t.id, !!busy || clip.chosen === t.id)}>
                  {clip.chosen === t.id ? '✓ Kept' : 'Keep this take'}
                </button>
              )}
              {t.video && (() => {
                const locked = !!busy || !canDeleteTake(film, index, t.id)
                return (
                  <button onClick={() => askDeleteTake(t, k)} disabled={locked} style={{ ...button(false, locked), ...(locked ? {} : { color: 'var(--pe-danger)' }) }}
                    title={canDeleteTake(film, index, t.id) ? 'Delete this take and its files' : 'This take is part of the film. Delete the later clips first.'}>
                    🗑 Delete
                  </button>
                )
              })()}
            </div>
          ))}
        </div>
      )}
      {pending && <div style={row}><button onClick={api.collect} style={button(false)}>Check ComfyUI now</button><span style={note}>Checked every 10 s. If nothing starts, look at the ComfyUI tab: it may be waiting for you to confirm a warning.</span></div>}
      {clip.takes.length > 0 && !pending && <div style={note}>Not happy? 🎲 New seed renders a take's prompt again. To change the prompt, edit it and press → ComfyUI. New takes are added, none are lost.</div>}

      {clip.chosen && (
        <div>
          <span style={label}>What the kept clip shows {busy === 'seen' ? '(looking…)' : '(editable; the next prompt builds on it)'}</span>
          <textarea value={clip.seen} onChange={(e) => api.patchClip(index, { seen: e.target.value })} rows={4} style={{ ...field, resize: 'vertical' }} />
          <div style={{ ...row, marginTop: 8 }}>
            <button onClick={() => api.lookAgain(index)} disabled={!!busy} style={button(false, !!busy)}>👁 Look again</button>
            {isLast && <>
              <button onClick={() => onNext(true)} disabled={!!busy} style={button(true, !!busy)}>Next clip ↪ seamless</button>
              <button onClick={() => onNext(false)} disabled={!!busy} style={button(true, !!busy)}>Next clip ✂ new scene</button>
            </>}
          </div>
        </div>
      )}

      {isLast && film.clips.length > 1 && (
        <div style={row}>
          <button onClick={askDeleteClip} disabled={clipLocked} style={{ ...button(false, clipLocked), ...(clipLocked ? {} : { color: 'var(--pe-danger)' }) }}>
            🗑 Delete clip {index + 1}
          </button>
          {pending && <span style={note}>Wait for the takes that are still rendering, or remove them from the list.</span>}
        </div>
      )}

      {chosenVideos(film).length > 1 && (
        <div style={row}>
          <button onClick={api.join} disabled={!!busy} style={button(false, !!busy)}>{busy === 'join' ? 'Joining…' : '🎬 Preview the film so far'}</button>
          <span style={note}>Preview at render size. For the final film use H3 Chain Upscale on h3_context_pe/film-{film.id}/scene-N.</span>
        </div>
      )}
      {joined && <ZoomableVideo src={comfyViewUrl(comfyUrl, joined)} caption="Film so far" radius={8} />}
      {error && <div style={warn}>{error}</div>}
    </div>
  )
}
