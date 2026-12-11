// An iterative film in the main MiniMax H3 pipeline: one clip is written, rendered
// as one or more takes, one take is chosen, and the next clip is written from it.
// Pure (no React, no fetch) — tested in test/filmChain.test.js.
//
// ComfyUI side (H3 Motion Context): every take saves its latent in its own folder,
// so nothing is ever overwritten. Choosing a take copies that latent into the
// scene's folder (clip_0000K), which the next clip continues from and which
// H3 Chain Upscale reads. A scene is one unbroken chain: a hard cut starts a new one.
// Each clip is written as one continuous shot; a change of view is a new clip.

import { chainPlanFor, clampChainSeconds } from './chainTiming'
import { parseH3Sections } from './directorShots'

export const FILM_FIRST_SECONDS = 7   // both land on the workflow's tested 192 frames
export const FILM_NEXT_SECONDS = 6
export const FILM_DRIFT_HINT_CLIPS = 4
export const MAX_TAKES = 3
const HISTORY_CHARS = 1200

export const newFilm = (id, { ts = Date.now() } = {}) => ({
  id: String(id).toLowerCase().replace(/[^a-z0-9]/g, '').slice(-12) || 'film',
  ts, title: '', goal: '', format: null,
  clips: [newClip(null, { continues: false })],
})

// `prev` null = first clip. `scene` counts chains; `pos` is the slot inside one.
export function newClip(prev, { continues = true, seconds } = {}) {
  const cont = !!prev && continues
  return {
    scene: prev ? (cont ? prev.scene : prev.scene + 1) : 1,
    pos: cont ? prev.pos + 1 : 1,
    seconds: clampChainSeconds(seconds, cont ? FILM_NEXT_SECONDS : FILM_FIRST_SECONDS),
    direction: '', prompt: '', seen: '', takes: [], chosen: null, stale: false,
  }
}

export const clipContinues = (clip) => clip.pos > 1
export const clipPlan = (clip) => chainPlanFor({ continues: clipContinues(clip), seconds: clip.seconds })
export const chosenTake = (clip) => clip?.takes.find((t) => t.id === clip.chosen) || null
export const sceneFolder = (film, scene) => `h3_context_pe/film-${film.id}/scene-${scene}`
export const slotFile = (pos) => `clip_${String(pos).padStart(5, '0')}.safetensors`

const withClip = (film, i, fn) => ({ ...film, clips: film.clips.map((c, k) => (k === i ? fn(c) : c)) })

export const updateClip = (film, i, patch) => withClip(film, i, (c) => ({ ...c, ...patch }))

// Add the next clip. Only possible once the last one has a chosen take.
export function addClip(film, { continues = true } = {}) {
  const prev = film.clips[film.clips.length - 1]
  if (!prev.chosen) return film
  return { ...film, clips: [...film.clips, newClip(prev, { continues })] }
}

// One letter per distinct prompt among a clip's takes, in order of first use.
export function promptVersions(takes) {
  const seen = []
  return takes.map((t) => {
    const text = t.prompt?.replace(/\s+/g, ' ').trim()
    if (!text) return '?'
    if (!seen.includes(text)) seen.push(text)
    const n = seen.indexOf(text)
    return n < 26 ? String.fromCharCode(65 + n) : String(n + 1)
  })
}

export const takeRendering = (take) => !take.video && !take.error

// Clips are only removed from the end, so a take that is part of the film can
// only go on the last clip; unused takes can go anywhere.
export const canDeleteTake = (film, i, takeId) => film.clips[i].chosen !== takeId || i === film.clips.length - 1

export const removeTake = (film, i, takeId) => withClip(film, i, (c) => ({
  ...c,
  takes: c.takes.filter((t) => t.id !== takeId),
  ...(c.chosen === takeId ? { chosen: null, seen: '', stale: false } : {}),
}))

export const canDeleteClip = (film) => film.clips.length > 1 && !film.clips[film.clips.length - 1].takes.some(takeRendering)

export const removeLastClip = (film) => (film.clips.length < 2 ? film : { ...film, clips: film.clips.slice(0, -1) })

// Choosing a different take of an earlier clip leaves the clips that continued it
// (same scene) out of step: they are marked, never deleted.
export function chooseTake(film, i, takeId) {
  const clip = film.clips[i]
  const changed = clip.chosen !== takeId
  return {
    ...film,
    clips: film.clips.map((c, k) => {
      if (k === i) return { ...c, chosen: takeId, stale: false, seen: changed ? '' : c.seen }
      if (changed && clip.chosen && k > i && c.scene === clip.scene) return { ...c, stale: true }
      return c
    }),
  }
}

export const takeOutputName = (film, i, takeId) => `film-${film.id}-c${String(i + 1).padStart(2, '0')}-${takeId}`

// The manifest's per-clip `chain` block for one take (read by the bridge).
export function takeChain(film, i, seed) {
  const clip = film.clips[i]
  const p = clipPlan(clip)
  return {
    continues: p.continues, lengthFrames: p.lengthFrames, contextFrames: p.contextFrames, dropFrames: p.dropFrames,
    index: clip.pos, seed,
    ...(p.continues ? { from: `${sceneFolder(film, clip.scene)}/${slotFile(clip.pos - 1)}` } : {}),
  }
}

// A continuing clip needs the clip before it chosen (that is the latent it loads).
export function sendBlocker(film, i) {
  if (clipContinues(film.clips[i]) && !film.clips[i - 1]?.chosen) {
    return `Choose a take for clip ${i} first — clip ${i + 1} continues from it.`
  }
  return ''
}

const clipStory = (clip) => {
  const text = chosenTake(clip)?.prompt || clip.prompt
  const detail = parseH3Sections(text).detailed.replace(/\s+/g, ' ').trim()
  return detail.length > HISTORY_CHARS ? `${detail.slice(0, HISTORY_CHARS)}…` : detail
}

// Everything the writer gets about clip `i` beyond the normal user message.
export function filmMessageBlock(film, i) {
  const clip = film.clips[i]
  const p = clipPlan(clip)
  const prev = film.clips[i - 1]
  const lines = [
    `Chained clip: the generated timeline is ${p.lengthSec} s; only ${p.startSec} s to ${p.endSec} s is kept in the film.`,
    `All beats and spoken words happen between ${p.startSec} s and ${p.endSec} s.`,
  ]
  if (film.goal.trim()) lines.push(`\nWhere the whole film is heading (move toward it step by step, taking as many clips as it needs; do not finish it in this clip unless asked): ${film.goal.trim()}`)
  if (!prev) {
    lines.push('This is the first clip of an ongoing film: it opens directly on its setup at 0 s and ends mid-story, open for the next clip.')
    return lines.join('\n')
  }
  lines.push(`\nThis is clip ${i + 1} of an ongoing film. What already happened:`)
  film.clips.slice(0, i).forEach((c, k) => lines.push(`Clip ${k + 1}: ${clipStory(c)}`))
  lines.push(`\nThe previous clip's full prompt:\n${(chosenTake(prev)?.prompt || prev.prompt).trim()}`)
  if (prev.seen.trim()) {
    lines.push(`\nWhat the rendered previous clip ACTUALLY shows (trust this over its prompt where they differ):\n${prev.seen.trim()}`)
  }
  lines.push(p.continues
    ? `\nThis clip CONTINUES the previous one as the same unbroken shot. From 0 to ${p.startSec} s it shows the previous clip's ending, which already exists.`
    : '\nThis clip starts a NEW scene: it opens directly on its new setup at 0 s (new angle or place), same people.')
  lines.push(
    clip.direction.trim()
      ? `What happens next, as asked by the user: ${clip.direction.trim()}`
      : 'The user gave no direction: invent the next beat yourself — one new, concrete development, not a repeat of what already happened.',
    'Keep the subject_definitions and every look (face, hair, clothing, room) consistent with the previous prompt. Never repeat a line that was already spoken.',
  )
  return lines.join('\n')
}

// What in a written clip prompt goes against "one continuous shot per clip". Only the
// description counts, without spoken lines and on-screen text.
export function filmShotIssues(prompt) {
  const text = parseH3Sections(prompt).detailed.replace(/<d>[\s\S]*?<\/d>/gi, ' ').replace(/"[^"\n]*"|“[^”\n]*”/g, ' ')
  const issues = []
  if (new Set([...text.matchAll(/\[Shot\s+(\d+)\]/gi)].map((m) => m[1])).size > 1) issues.push('more than one shot')
  if (/(?<![\w-])cut(?:s|ting|aways?)?(?![\w-])/i.test(text)) issues.push('the word "cut"')
  return issues
}

// A refine call gets no "Chained clip" block, so the length is stated here.
export const filmOneShotFix = (clip) => `Rewrite the description as ONE continuous shot: a single [Shot 1] (0.00–${clipPlan(clip).lengthSec.toFixed(2)}s), no later shot markers or shot timestamps, and never the word "cut". Turn changes of framing into camera movement and drop whatever does not fit into one shot. Keep everything else.`

// The seconds of a delivered clip worth showing the vision model: a few across
// it, most near the end, which is where the next clip picks up.
export function seenFrameTimes(duration) {
  const last = Math.max(0, duration - 0.05)
  const times = [0, duration * 0.35, duration * 0.65, duration - 1.2, duration - 0.6, last]
  return [...new Set(times.map((t) => Math.round(Math.max(0, Math.min(last, t)) * 100) / 100))].sort((a, b) => a - b)
}

export const VISION_PROMPT_FILM_END = `You see frames of one video clip in time order, each labeled with its timestamp.
The next clip will continue from its LAST frame. Answer in two short plain paragraphs:
1. What visibly happened over the clip, in order.
2. The exact state in the last frame: each person's position, posture, gaze, hands, facial expression and clothing, objects they touch, the framing and camera movement, the light.
Describe only what is visible. No interpretation, no suggestions.`

// The chosen videos in film order, for the preview join.
export const chosenVideos = (film) => film.clips.map((c) => chosenTake(c)?.video).filter(Boolean)
