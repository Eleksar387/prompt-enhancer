// Pure timing rules for a chained H3 film (ComfyUI-H3-Motion-Context, the
// H3_chain_boudoir_ref2va workflow). Tested in test/chainTiming.test.js.
//
// A chained clip is generated longer than what you see: the first 22 frames of a
// continuing clip repeat the previous clip (trimmed off), and "Geiru drop" cuts
// the last 17 frames of EVERY clip. So a clip's `duration` means delivered
// seconds, and the writer and ComfyUI get the longer generated length.

export const CHAIN_FPS = 24
export const CHAIN_CONTEXT_FRAMES = 22 // Motion Context `context_length`
export const CHAIN_DROP_FRAMES = 17    // Geiru drop
export const CHAIN_MIN_SECONDS = 4
export const CHAIN_MAX_SECONDS = 12    // delivered; keeps the generated clip under ~13.7 s

const round2 = (n) => Math.round(n * 100) / 100

export const clampChainSeconds = (v, fallback = 7) => {
  const n = Number(v)
  if (!Number.isFinite(n) || n <= 0) return fallback
  return Math.max(CHAIN_MIN_SECONDS, Math.min(CHAIN_MAX_SECONDS, Math.round(n)))
}

// A clip carries on from the one before only inside the same scene AND location;
// anything else restarts the chain with a hard cut.
export function continuesPrevious(shots, i) {
  const cur = shots?.[i], prev = shots?.[i - 1]
  if (!cur || !prev) return false
  return String(cur.scene_id) === String(prev.scene_id)
    && String(cur.location_id ?? '') === String(prev.location_id ?? '')
}

// What a continuing clip's prompt was told about the ending it picks up from.
const joinSource = (prev) => [
  (prev?.end_state || prev?.primary_beat || prev?.visual_action || '').trim(),
  prev?.camera_framing || '', prev?.camera_movement || '',
].join(' | ')

// → { continues, contextFrames, dropFrames, lengthFrames, lengthSec, startSec, endSec }
// startSec..endSec is the part of the generated timeline that survives trimming.
export function chainPlanFor({ continues, seconds }) {
  const head = continues ? CHAIN_CONTEXT_FRAMES : 0
  const need = clampChainSeconds(seconds) * CHAIN_FPS + head + CHAIN_DROP_FRAMES
  // H3 frame counts are 5 + 17n; round UP so nothing planned is lost.
  const lengthFrames = 5 + 17 * Math.ceil((need - 5) / 17)
  return {
    continues: !!continues,
    contextFrames: CHAIN_CONTEXT_FRAMES,
    dropFrames: CHAIN_DROP_FRAMES,
    lengthFrames,
    lengthSec: round2(lengthFrames / CHAIN_FPS),
    startSec: round2(head / CHAIN_FPS),
    endSec: round2((lengthFrames - CHAIN_DROP_FRAMES) / CHAIN_FPS),
  }
}

// The same for clip `i` of a Director's cut, plus what it picks up from.
export function chainPlan(shots, i) {
  const continues = continuesPrevious(shots, i)
  return {
    ...chainPlanFor({ continues, seconds: shots?.[i]?.duration }),
    ...(continues ? { from: joinSource(shots[i - 1]) } : {}),
  }
}

// Was a prompt written for a different chain position than the cut has now?
export const chainPlanStale = (written, current) =>
  (!!written !== !!current)
  || (!!current && (written.continues !== current.continues || written.lengthFrames !== current.lengthFrames
    || written.from !== current.from))

// The clip writer's user-message block. Built from the Director's cut only (not
// from the previous clip's generated prompt), so Phase 3 can stay parallel.
export function chainMessageBlock(plan, prevShot) {
  const lines = [
    `Chained clip: the generated timeline is ${plan.lengthSec} s; only ${plan.startSec} s to ${plan.endSec} s is kept in the film.`,
    `All beats, shot changes and spoken words happen between ${plan.startSec} s and ${plan.endSec} s.`,
  ]
  if (plan.continues && prevShot) {
    const state = (prevShot.end_state || prevShot.primary_beat || prevShot.visual_action || '').trim()
    lines.push(
      `This clip CONTINUES the previous clip without a cut. From 0 to ${plan.startSec} s it shows the previous clip's ending, which already exists:`,
      `- state at the join: ${state || 'as the previous action left it'}`,
      `- framing: ${prevShot.camera_framing || 'unchanged'}`,
      `- camera move in progress: ${prevShot.camera_movement || 'none stated'}`,
    )
  } else {
    lines.push('This clip starts a new chain: it opens on a clean cut at 0 s.')
  }
  return lines.join('\n')
}
