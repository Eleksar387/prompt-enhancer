// Constants and pure helpers the Scriptwriter panel and its screens both use.
import {
  TARGETS, MINIMAX_H3_RESOLUTIONS, MINIMAX_H3_REF_ROLES, MINIMAX_H3_PRESERVE_OPTIONS,
  targetsWithCap, caps, aspectParts,
} from '../../constants'

// Frame-still targets (portraits and LTX interpolation frames).
//
// The picker has its own order here — the one it has always had — because TARGETS
// orders the main rail, and anything marked frameTarget but missing from the order
// is swept in at the end so a newly-added target is never silently hidden.
//
// Z-Image Turbo is the default here (see PORTRAIT_DEFAULT_TARGET below) and is a
// registered target like the rest, so nothing about it is special-cased any more.
const FRAME_TARGET_ORDER = ['flux', 'flux2klein', 'zimage', 'sdxl']
export const FRAME_TARGETS = [
  ...FRAME_TARGET_ORDER,
  ...targetsWithCap('frameTarget').map(t => t.id).filter(id => !FRAME_TARGET_ORDER.includes(id)),
].map(id => {
  const t = TARGETS[id]
  return caps(t).frameTarget ? { id, label: t.short || t.label.split(' \u00b7 ')[0] } : null
}).filter(Boolean)

export const FRAME_SYSTEM = Object.fromEntries(
  FRAME_TARGETS.map(f => [f.id, TARGETS[f.id].system]))

// What a character portrait is generated with unless the user picks otherwise. Its
// id is persisted in saved portrait drafts, so it is named once here.
export const PORTRAIT_DEFAULT_TARGET = 'zimage'

// Phase 3 output model — one global choice for the whole run. Chosen on the
// script-review screen so the Director (phase 2) can specialise for it.
export const DEFAULT_PROMPT_TARGET = 'minimax_h3'

// Clip-prompt targets, from the table (`caps.clipTarget`), default first.
export const PROMPT_TARGETS = targetsWithCap('clipTarget')
  .map(t => ({ id: t.id, label: t.clipLabel || t.short || t.label.split(' \u00b7 ')[0] }))
  .sort((a, b) => (a.id === DEFAULT_PROMPT_TARGET ? -1 : b.id === DEFAULT_PROMPT_TARGET ? 1 : 0))
export const PROMPT_TARGET_LABEL = Object.fromEntries(PROMPT_TARGETS.map(t => [t.id, t.label]))

// Resolve the aspect-ratio state id to its MINIMAX_H3_RESOLUTIONS entry (used as
// the target-agnostic aspect-ratio list — only its orientation/ratio token
// matters here, not the H3 pixel dimensions).
export const aspectRes = (id) => MINIMAX_H3_RESOLUTIONS.find(r => r.id === id) || MINIMAX_H3_RESOLUTIONS[0]
export const aspectToken = (id) => aspectParts(aspectRes(id)).token || '16:9'

export const roleDef      = (id) => MINIMAX_H3_REF_ROLES.find(r => r.id === id) || MINIMAX_H3_REF_ROLES[0]
export const preserveDef  = (id) => MINIMAX_H3_PRESERVE_OPTIONS.find(p => p.id === id) || MINIMAX_H3_PRESERVE_OPTIONS[1]
export const roleLabel     = (id) => roleDef(id).label
export const preserveLabel = (id) => preserveDef(id).label
export const preserveMarker = (id) => preserveDef(id).marker

export const FRAME_KEYS = ['first', 'mid', 'last']
export const FRAME_LABELS = { first: 'First frame', mid: 'Mid frame', last: 'Last frame' }

// Stable identifier for a reference image across serialize / rehydrate (the
// in-memory `id` is regenerated on load). Used to pin an explicit reference set
// on a clip (shot.refs).
export const refKey = (im) => im.hash || (im.caption || '').trim() || im.fileName || ''

// The bible name a linked reference belongs to ('' when unlinked).
export const refEntityName = (im, script) => {
  if (im.linkType === 'character') return (script?.characters || []).find(c => c.id === im.linkId)?.name || ''
  if (im.linkType === 'location')  return (script?.locations  || []).find(l => l.id === im.linkId)?.name || ''
  return ''
}

export const PACING_OPTIONS = [
  { id: 'tight',    label: 'Tight'    },
  { id: 'standard', label: 'Standard' },
  { id: 'loose',    label: 'Loose'    },
]

export const H3_DURATIONS = [4, 5, 6, 7, 8, 10, 12, 15]
export const LTX_DURATIONS = [4, 8, 12, 16, 20]

// MiniMax H3's audio input takes up to two separate voice-timbre samples
// (ref_audio_0 / ref_audio_1 — <Audio 1> / <Audio 2> in the schema), so a
// shot can carry TWO voice references, not just one.
export const MAX_VOICES_PER_SHOT = 2

// Reference-image link types → a sensible default H3 role. The user can override
// the role per image; the link (which character / location it is) drives which
// shots the reference is attached to in the Ref2VA phase-3 output.
export const REF_LINK_TYPES = [
  { id: 'character', label: 'Character', role: 'subject_identity', preserve: 'exact'       },  // lock the face
  { id: 'wardrobe',  label: 'Wardrobe',  role: 'wardrobe',         preserve: 'strong'      },
  { id: 'location',  label: 'Location',  role: 'environment',      preserve: 'guide'       },  // transfer the room, don't pixel-lock
  { id: 'style',     label: 'Style',     role: 'style',            preserve: 'inspiration' },
  { id: 'prop',      label: 'Prop',      role: 'product_object',   preserve: 'strong'      },
  { id: 'pose',      label: 'Pose',      role: 'pose_composition', preserve: 'guide'       },  // staging only — the look comes from the script
]
export const linkTypeDef  = (id) => REF_LINK_TYPES.find(t => t.id === id) || null
