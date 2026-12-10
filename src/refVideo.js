// MiniMax H3 reference video (<Video 1>): one clip in Ref2VA mode. The vision
// model describes sampled frames, the writer cites the clip, and the export ZIP
// ships the file for the bridge's PEClipVideo node. No sound is ever analysed.

import { MINIMAX_H3_PRESERVE_OPTIONS } from './constants'

export const REF_VIDEO_MIN_SECONDS = 2
export const REF_VIDEO_MAX_SECONDS = 15
export const REF_VIDEO_MAX_BYTES = 25 * 1024 * 1024
export const REF_VIDEO_FRAMES = 12
const FRAME_MAX_DIM = 768
const DURATION_SLACK = 0.05 // container rounding on an exact 2 s / 15 s clip

export const REF_VIDEO_TAKES = [
  { id: 'all', label: 'Motion + camera + cuts', aspect: 'subject motion, camera movement, cuts and pacing' },
  { id: 'motion', label: 'Subject motion', aspect: 'subject motion and action' },
  { id: 'camera', label: 'Camera movement', aspect: 'camera movement' },
  { id: 'cuts', label: 'Cuts and pacing', aspect: 'cuts, shot rhythm and pacing' },
]
export const refVideoTake = (id) => REF_VIDEO_TAKES.find(t => t.id === id) || REF_VIDEO_TAKES[0]

// Opt-in extras: the look and the room come from the clip only when switched on.
export const REF_VIDEO_EXTRAS = [
  { field: 'keepLook', section: 'appearance', label: 'People & clothing', aspect: 'appearance and clothing' },
  { field: 'keepSetting', section: 'setting', label: 'Setting & items', aspect: 'setting and objects' },
]
// What the writer is told to take from the clip.
export const refVideoAspect = (v) =>
  [refVideoTake(v.take).aspect, ...REF_VIDEO_EXTRAS.filter(x => v[x.field]).map(x => x.aspect)].join(', ')
const preserveOption = (id) => MINIMAX_H3_PRESERVE_OPTIONS.find(p => p.id === id) || MINIMAX_H3_PRESERVE_OPTIONS[1]

export function refVideoError({ type, size, duration }) {
  if (type && !type.startsWith('video/')) return 'That file is not a video.'
  if (size > REF_VIDEO_MAX_BYTES) return `The video is ${(size / 1024 / 1024).toFixed(1)} MB; the limit is ${REF_VIDEO_MAX_BYTES / 1024 / 1024} MB.`
  if (duration !== undefined) {
    if (!Number.isFinite(duration)) return 'The video length could not be read.'
    if (duration < REF_VIDEO_MIN_SECONDS - DURATION_SLACK || duration > REF_VIDEO_MAX_SECONDS + DURATION_SLACK) {
      return `The video is ${duration.toFixed(1)} s long; MiniMax H3 takes ${REF_VIDEO_MIN_SECONDS}–${REF_VIDEO_MAX_SECONDS} s.`
    }
  }
  return ''
}

// Evenly spaced from the first frame to just before the end.
export function frameTimes(duration, count = REF_VIDEO_FRAMES) {
  const last = Math.max(0, duration - 0.1)
  return Array.from({ length: count }, (_, i) => Math.round((last * i / (count - 1)) * 100) / 100)
}

export const refVideoExt = (v) => {
  const fromName = v.fileName && v.fileName.includes('.') ? v.fileName.split('.').pop() : ''
  return (fromName || (v.mediaType || '').split('/')[1] || 'mp4').toLowerCase()
}

export const refVideoToSnap = (v) => (v && v.base64
  ? { base64: v.base64, mediaType: v.mediaType, fileName: v.fileName, duration: v.duration, take: v.take, preserve: v.preserve, note: v.note || '', keepLook: !!v.keepLook, keepSetting: !!v.keepSetting }
  : null)

export const refVideoFromSnap = (v) => (v && typeof v === 'object' && v.base64
  ? {
      base64: v.base64, mediaType: v.mediaType || 'video/mp4', fileName: v.fileName || 'reference-video.mp4',
      duration: v.duration || 0, take: refVideoTake(v.take).id, preserve: preserveOption(v.preserve).id, note: v.note || '', keepLook: !!v.keepLook, keepSetting: !!v.keepSetting,
    }
  : null)

// ── saved descriptions and reuse ────────────────────────────────────────────
// One full description per clip (content hash), kept in the per-hash record
// images use; "take" is applied when it is sent. The prefix keeps the key apart
// from image role ids.
export const VIDEO_CAPTION_KEY = 'video:full'

export const knownVideoDescription = (meta, hash) =>
  String(meta?.[hash]?.captions?.[VIDEO_CAPTION_KEY] || '').trim()

// Library clips plus the clips of past generations, one row per content hash,
// newest first. A library item wins (it carries the id needed to remove it).
export function collectVideos(history, library) {
  const byHash = new Map()
  const add = (v, ts, libraryId) => {
    if (!v || !v.url || !v.hash) return
    const prev = byHash.get(v.hash)
    if (prev && (prev.libraryId || (!libraryId && prev.ts >= ts))) return
    byHash.set(v.hash, {
      hash: v.hash, url: v.url, libraryId, ts,
      fileName: v.fileName || 'reference-video.mp4', mediaType: v.mediaType || 'video/mp4',
      duration: v.duration || 0, take: refVideoTake(v.take).id, preserve: preserveOption(v.preserve).id, note: v.note || '', keepLook: !!v.keepLook, keepSetting: !!v.keepSetting,
    })
  }
  for (const item of library || []) add(item, item.ts || 0, item.id)
  for (const h of history || []) add(h.refVideo, h.ts || 0, null)
  return [...byHash.values()].sort((a, b) => b.ts - a.ts)
}

// ── browser-only: decoding ──────────────────────────────────────────────────

function openVideo(src) {
  return new Promise((resolve, reject) => {
    const el = document.createElement('video')
    el.muted = true
    el.preload = 'auto'
    el.playsInline = true
    const fail = () => reject(new Error('This browser cannot decode the video (try H.264 MP4 or WebM).'))
    const timer = setTimeout(fail, 20000)
    el.onloadeddata = () => { clearTimeout(timer); el.videoWidth ? resolve(el) : fail() }
    el.onerror = () => { clearTimeout(timer); fail() }
    el.src = src
  })
}

const dataUrl = (v) => `data:${v.mediaType || 'video/mp4'};base64,${v.base64}`

const readAsBase64 = (file) => new Promise((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result).split(',')[1] || '')
  r.onerror = () => reject(new Error('The file could not be read.'))
  r.readAsDataURL(file)
})

// File → workspace object. Throws a user-readable Error when it is not usable.
export async function loadRefVideo(file) {
  const early = refVideoError({ type: file.type, size: file.size })
  if (early) throw new Error(early)
  const url = URL.createObjectURL(file)
  let duration
  try { duration = (await openVideo(url)).duration } finally { URL.revokeObjectURL(url) }
  const late = refVideoError({ type: file.type, size: file.size, duration })
  if (late) throw new Error(late)
  return {
    base64: await readAsBase64(file), mediaType: file.type || 'video/mp4', fileName: file.name,
    duration: Math.round(duration * 100) / 100, take: 'all', preserve: 'strong', note: '', keepLook: false, keepSetting: false,
  }
}

const seek = (el, t) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`Could not read the video frame at ${t}s.`)), 10000)
  el.onseeked = () => { clearTimeout(timer); resolve() }
  el.currentTime = t
})

// → [{ t, base64 }] JPEG frames, long edge ≤ 768 px.
export async function sampleRefVideoFrames(video, timesFor = frameTimes) {
  const el = await openVideo(dataUrl(video))
  const duration = Number.isFinite(el.duration) ? el.duration : video.duration
  const scale = Math.min(1, FRAME_MAX_DIM / Math.max(el.videoWidth, el.videoHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(el.videoWidth * scale)
  canvas.height = Math.round(el.videoHeight * scale)
  const ctx = canvas.getContext('2d')
  const frames = []
  // A first seek to exactly 0 may not fire `seeked`; nudge it.
  for (const t of timesFor(duration)) {
    await seek(el, Math.max(0.001, t))
    ctx.drawImage(el, 0, 0, canvas.width, canvas.height)
    frames.push({ t, base64: canvas.toDataURL('image/jpeg', 0.85).split(',')[1] })
  }
  return frames
}

// ── vision ──────────────────────────────────────────────────────────────────

// One answer in fixed sections, so code can send only the parts "take" asks for.
export const VISION_PROMPT_REF_VIDEO = `You are a vision model describing a reference video for a downstream video-prompt writer.
You get frames of ONE clip in time order, each labeled with its timestamp. Describe what changes over time, not each frame on its own.
Answer with exactly these five sections, in this order, each starting on its own line with its label:
MOTION: what moves and how, in order with approximate times (body movements, gestures, expressions, interactions, speed, rhythm).
CAMERA: framing, angle, movement such as push in, pan, tracking or static, and its speed.
CUTS: cuts or transitions with their times, shot rhythm and pacing; "No cuts." for a single take.
APPEARANCE: who or what is seen: people, hair, clothing, looks.
SETTING: the place, background, objects, lighting and colours.
In MOTION, CAMERA and CUTS use neutral words only: "the person", "a second person", "an object", "a surface". No gender, age, hair, body or skin features, clothing, colours, brand or room names there; all of that belongs in APPEARANCE or SETTING. Name an object in MOTION only as far as the movement depends on it (sits on a seat, lifts an object).
Never name a colour in MOTION, CAMERA or CUTS, but keep every direction, distance, speed and timing there. APPEARANCE and SETTING are where colours and looks are described in full.
State only what the frames show; if something between two frames is unclear, do not guess. You have no sound: never describe or invent speech, music or sound effects. Plain sentences, at most 220 words in total, no other headings, no commentary.`

export function refVideoVisionContent(video, frames) {
  const content = []
  for (const f of frames) {
    content.push({ type: 'text', text: `Frame at ${f.t.toFixed(2)}s:` })
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: f.base64 } })
  }
  content.push({ type: 'text', text: `The clip is ${Number(video.duration).toFixed(1)} s long. Describe it in the five sections.` })
  return content
}

const SECTION_IDS = ['motion', 'camera', 'cuts', 'appearance', 'setting']
// A label at the start of a line (any case, markdown tolerated), or in capitals anywhere.
const LABEL_RE = /(?:^[ \t>#*-]*(motion|camera|cuts|appearance|setting)|\b(MOTION|CAMERA|CUTS|APPEARANCE|SETTING))[*_]*[ \t]*:[*_]*/gim

// Description → { motion, camera, cuts, appearance, setting }, or null unless all
// five labels are there: with one missing, its text sits inside another section.
export function splitSections(text) {
  const src = String(text || '')
  // the `i` flag is for line-start labels; mid-line ones must really be capitals
  const marks = [...src.matchAll(LABEL_RE)].filter(m => m[1] || m[2] === m[2].toUpperCase())
  const out = {}
  marks.forEach((m, i) => {
    const id = (m[1] || m[2]).toLowerCase()
    const body = src.slice(m.index + m[0].length, marks[i + 1]?.index ?? src.length).replace(/\s+/g, ' ').trim()
    out[id] = [out[id], body].filter(Boolean).join(' ')
  })
  return SECTION_IDS.every(id => id in out) ? out : null
}

const TAKE_SECTIONS = { all: ['motion', 'camera', 'cuts'], motion: ['motion'], camera: ['camera'], cuts: ['cuts'] }

// The part of a description that goes to the writer; '' when there is none.
export function selectSections(description, video) {
  const parts = splitSections(description)
  if (!parts) return ''
  const ids = [...TAKE_SECTIONS[refVideoTake(video.take).id], ...REF_VIDEO_EXTRAS.filter(x => video[x.field]).map(x => x.section)]
  return ids.filter(id => parts[id]).map(id => `${id[0].toUpperCase()}${id.slice(1)}: ${parts[id]}`).join(' ')
}

export const REF_VIDEO_UNSPLIT_MESSAGE =
  'The video description has no usable MOTION / CAMERA / CUTS / APPEARANCE / SETTING sections, so nothing was sent. Use "Describe again", or add the labels to the saved description.'

// ── writer ──────────────────────────────────────────────────────────────────

// One line per field, so Adapt and the history editor can parse the block.
export function buildRefVideoBlock(video, description) {
  const p = preserveOption(video.preserve)
  const oneLine = (description || '').replace(/\s*\n\s*/g, ' ').trim()
  let line = `Video 1 — reference video (take: ${refVideoAspect(video)}, preservation: ${p.label} (${p.marker}), ${Number(video.duration).toFixed(1)}s): ${oneLine}`
  if (video.note && video.note.trim()) line += `\n   Requested use of this reference: ${video.note.trim()}`
  return line
}

export const REF_VIDEO_LINE_RE = /^Video\s+1\s+—\s+reference video\s+\(take:\s+(.+?),\s+preservation:.*?s\):\s*(.*)$/

// Appended to the writer system prompt only when a video is attached, so prompts
// without one stay byte-identical.
export const REF_VIDEO_ADDENDUM = `

REFERENCE VIDEO ATTACHED. This overrides the Ref2VA statement that this pipeline never passes a source video. The user message contains a line "Video 1 — reference video (…)"; the video model receives that clip as <Video 1>.
- subject_definitions: add one line "<Video 1> is the reference for …", naming only the aspect(s) listed after "take:". It may be the only label when there are no image references; never invent a <Picture N> or "from <Picture N>" for it. With no image or RefMod references, use no <Subject N> tag anywhere; name people, animals and objects in plain words.
- retention_analysis: add "<Video 1> (<aspect>): <marker> - <short reason>" using the marker on its line.
- summary: the task type is "reference generation". Never "video editing" or "video continuation".
- detailed_description: apply the listed aspect(s) in the shots where they take effect and cite <Video 1> there, in your own words and fitted to the target duration.
- The "(take: …, preservation: …, N.Ns)" part of that line is metadata: never copy it into the output.
- Take ONLY the listed aspect(s). The people, clothing, setting and look come from the scene text and the other references, not from the clip, unless they are listed after "take:" or the "Requested use of this reference" line asks for it. Never take speech, music or sound from it.`
