import { useEffect, useRef, useState } from 'react'
import Modal from './Modal'
import { comfyViewUrl } from '../comfy'
import { useVideoSource } from '../hooks/useVideoSource'
import { promptVersions } from '../filmChain'
import { promptDiff } from '../textDiff'

const MAX_SHOWN = 4
const DEFAULT_SHOWN = 3

// The kept take plus the newest others, in take order.
export function defaultCompare(takes, chosen) {
  const ids = takes.filter((t) => t.video).map((t) => t.id)
  const kept = ids.includes(chosen) ? [chosen] : []
  const picked = new Set([...kept, ...ids.filter((id) => id !== chosen).reverse().slice(0, DEFAULT_SHOWN - kept.length)])
  return ids.filter((id) => picked.has(id))
}

function Player({ src, muted, rate }) {
  const ref = useRef(null)
  useVideoSource(ref, src)
  // loading a file resets the rate to the default one, so set both
  useEffect(() => { ref.current.defaultPlaybackRate = rate; ref.current.playbackRate = rate }, [rate])
  return <video ref={ref} src={src} controls muted={muted} preload="auto" className="compare-video" />
}

function Changes({ reference, take, referenceName }) {
  if (!take.prompt || !reference.prompt) return <span className="note-block">No prompt stored, nothing to compare.</span>
  const sections = promptDiff(reference.prompt, take.prompt)
  const length = take.seconds !== reference.seconds && take.seconds && reference.seconds
    ? <span key="length" className="note-block">Length {take.seconds} s, {referenceName} has {reference.seconds} s.</span>
    : null
  if (!sections.length) return <>{length}<span className="note-block">Same prompt text as {referenceName}.</span></>
  return [length, ...sections.map((s) => (
    <div key={s.label} className="compare-text">
      <strong>{s.label}</strong>{' '}
      {s.parts.map((p, i) => {
        const Tag = p.type === 'add' ? 'ins' : p.type === 'del' ? 'del' : 'span'
        return <Tag key={i}>{p.text} </Tag>
      })}
    </div>
  ))]
}

// Several takes of one clip side by side: shared playback, and what each prompt
// changes against a reference take.
export default function TakeCompare({ clip, clipNumber, comfyUrl, busy, error, onChoose, onClose }) {
  const versions = promptVersions(clip.takes)
  const all = clip.takes.map((t, k) => ({ ...t, number: k + 1, version: versions[k] })).filter((t) => t.video)
  const [picked, setPicked] = useState(() => defaultCompare(clip.takes, clip.chosen))
  const [soundId, setSoundId] = useState(null)
  const [referenceId, setReferenceId] = useState(clip.chosen)
  const [slow, setSlow] = useState(false)
  const columns = useRef(null)

  const shown = all.filter((t) => picked.includes(t.id))
  const sound = shown.find((t) => t.id === soundId) || shown[0]
  const reference = shown.find((t) => t.id === referenceId) || shown[0]
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  const each = (fn) => columns.current?.querySelectorAll('video').forEach(fn)
  const play = (v) => v.play()?.catch(() => {}) // a file that cannot load stays paused

  return (
    <Modal title={`Compare takes · clip ${clipNumber}`} onClose={onClose} wide>
      <div className="row-center">
        {all.map((t) => (
          <label key={t.id} className="row-check note-block">
            <input type="checkbox" checked={picked.includes(t.id)} disabled={!picked.includes(t.id) && picked.length >= MAX_SHOWN} onChange={() => toggle(t.id)} />
            Take {t.number} · Prompt {t.version}{clip.chosen === t.id ? ' ✓' : ''}
          </label>
        ))}
      </div>
      <div className="row-center-mt">
        <button type="button" onClick={() => each(play)} className="btn btn-lg btn-accent">▶ Play all</button>
        <button type="button" onClick={() => each((v) => v.pause())} className="btn btn-lg">⏸ Pause</button>
        <button type="button" onClick={() => each((v) => { v.currentTime = 0; play(v) })} className="btn btn-lg">⟲ Restart together</button>
        <label className="row-check note-block">
          <input type="checkbox" checked={slow} onChange={(e) => setSlow(e.target.checked)} /> half speed
        </label>
      </div>
      {error && <div className="error-text">{error}</div>}
      {!shown.length && <p className="note-block">Tick the takes to compare.</p>}

      <div ref={columns} className="compare-columns">
        {shown.map((t) => (
          <div key={t.id} className="compare-column">
            <span className="label-strong">Take {t.number} · Prompt {t.version}</span>
            <span className="note-block">seed {t.seed}{t.seconds ? ` · ${t.seconds} s` : ''}</span>
            <Player src={comfyViewUrl(comfyUrl, t.preview || t.video)} muted={t.id !== sound.id} rate={slow ? 0.5 : 1} />
            <label className="row-check note-block">
              <input type="radio" name="compare-sound" checked={t.id === sound.id} onChange={() => setSoundId(t.id)} /> sound
            </label>
            <label className="row-check note-block">
              <input type="radio" name="compare-reference" checked={t.id === reference.id} onChange={() => setReferenceId(t.id)} /> compare against this
            </label>
            <button type="button" onClick={() => onChoose(t.id)} disabled={!!busy || clip.chosen === t.id} className={`btn btn-lg${clip.chosen !== t.id ? ' btn-accent' : ''}`}>
              {clip.chosen === t.id ? '✓ Kept' : 'Keep this take'}
            </button>
            {t.id === reference.id
              ? <span className="note-block">Reference: the others show what they change against this prompt.</span>
              : <Changes reference={reference} take={t} referenceName={`take ${reference.number}`} />}
          </div>
        ))}
      </div>
    </Modal>
  )
}
