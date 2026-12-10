// MiniMax H3 reference video: the pure parts (browser decoding is not covered).
import { describe, it, expect } from 'vitest'
import {
  refVideoError, frameTimes, buildRefVideoBlock, refVideoVisionContent, refVideoToSnap, refVideoFromSnap, refVideoExt,
  REF_VIDEO_MAX_BYTES, VIDEO_CAPTION_KEY, knownVideoDescription, collectVideos, splitSections, selectSections,
} from '../src/refVideo.js'
import { buildSnapshot, snapshotToWorkspace, hasRequiredImages, canGenerate, refModOnly } from '../src/workspace.js'
import { buildWriterUserText, foldCaption } from '../src/adapt.js'
import { checkH3Prompt } from '../src/h3PromptCheck.js'
import { TARGETS } from '../src/constants.js'

const video = { base64: 'QUJD', mediaType: 'video/mp4', fileName: 'walk.mp4', duration: 8, take: 'camera', preserve: 'strong', note: '', keepLook: false, keepSetting: false }
const ws = (extra = {}) => ({
  target: 'minimax_h3', targetType: 'video', show: TARGETS.minimax_h3.show, frameMode: 'ref',
  h3RatioId: 'land169', refImages: [], refAudios: [], refVideo: video, scene: 'a walk', ...extra,
})

describe('limits', () => {
  it('accepts 2–15 s and rejects everything else, without trimming', () => {
    for (const d of [2, 8, 15]) expect(refVideoError({ type: 'video/mp4', size: 1, duration: d })).toBe('')
    for (const d of [1.5, 15.5, Infinity, NaN]) expect(refVideoError({ type: 'video/mp4', size: 1, duration: d })).not.toBe('')
  })
  it('rejects oversized and non-video files', () => {
    expect(refVideoError({ type: 'video/mp4', size: REF_VIDEO_MAX_BYTES + 1 })).toMatch(/limit/)
    expect(refVideoError({ type: 'image/png', size: 1 })).toMatch(/not a video/)
  })
  it('samples 12 increasing times inside the clip', () => {
    const t = frameTimes(8)
    expect(t).toHaveLength(12)
    expect(t[0]).toBe(0)
    expect(t[11]).toBeLessThan(8)
    expect([...t].sort((a, b) => a - b)).toEqual(t)
  })
})

describe('vision and writer text', () => {
  it('labels every frame with its timestamp', () => {
    const c = refVideoVisionContent(video, [{ t: 0, base64: 'a' }, { t: 1.5, base64: 'b' }])
    expect(c.filter(b => b.type === 'image')).toHaveLength(2)
    expect(c[2].text).toBe('Frame at 1.50s:')
    expect(c.at(-1).text).toMatch(/five sections/)
  })
  const block = buildRefVideoBlock({ ...video, note: 'on a beach' }, 'A man walks.\nThe camera pans.')
  it('builds a one-line block plus the requested use', () => {
    expect(block).toBe('Video 1 — reference video (take: camera movement, preservation: Strong (partially_preserved), 8.0s): A man walks. The camera pans.\n   Requested use of this reference: on a beach')
  })
  it('words the writer message for a video-only run', () => {
    const text = buildWriterUserText({ target: 'minimax_h3', targetType: 'video', frameMode: 'ref', scene: 'a walk', duration: '8 seconds', frameDescription: block, hasImg: true })
    expect(text).toContain('Cite it as <Video 1>')
    expect(text).not.toContain('Reference images')
  })
  it('keeps the RefMod framing when a video comes with RefMods', () => {
    const text = buildWriterUserText({ target: 'minimax_h3', targetType: 'video', frameMode: 'ref', scene: 'a walk', duration: '8 seconds', frameDescription: `${block}\n\nRefMod <Subject 1> — a woman`, hasImg: true })
    expect(text).toContain('RefMods loaded straight into the video model')
    expect(text).toContain('not a RefMod: cite it as <Video 1>')
  })
  it('folds the block for Adapt', () => {
    expect(foldCaption(block, 'ref')).toContain('Reference for camera movement: A man walks.')
  })
})

describe('workspace', () => {
  it('round-trips through a snapshot, only in H3 ref mode', () => {
    const snap = buildSnapshot(ws(), { model: 'm', outputCount: 1 })
    expect(snapshotToWorkspace(snap).refVideo).toEqual(video)
    expect(buildSnapshot(ws({ frameMode: 'single' }), { model: 'm', outputCount: 1 }).refVideo).toBeNull()
    expect(refVideoFromSnap(null)).toBeNull()
    expect(refVideoToSnap({ fileName: 'no-bytes' })).toBeNull()
    expect(refVideoExt(video)).toBe('mp4')
  })
  it('counts a video alone as enough to generate', () => {
    expect(hasRequiredImages(ws())).toBe(true)
    expect(canGenerate(ws({ scene: '' }))).toBe(true)
    expect(hasRequiredImages(ws({ refVideo: null }))).toBe(false)
    expect(refModOnly(ws({ activeRefModIds: ['x'] }))).toBe(false)
  })
})

describe('validator', () => {
  const prompt = (cite) => `subject_definitions:\n${cite} is the reference for camera movement.\nsummary:\n[reference generation] x\nretention_analysis:\n${cite}: weak_reference - x\ndetailed_description:\nStyle. [Shot 1] x\noverall_soundscape:\nx\nnon_diegetic_music:\nN/A`
  const warnings = (text, refVideo) => checkH3Prompt(text, { mode: 'Ref2VA', refVideo }).warnings.join(' | ')
  it('warns when an attached video is never cited, or a cited one is missing', () => {
    expect(warnings(prompt('<Audio 1>'), true)).toMatch(/never mentioned/)
    expect(warnings(prompt('<Video 1>'), true)).not.toMatch(/Video/)
    expect(warnings(prompt('<Video 1>'), false)).toMatch(/no reference video/)
    expect(warnings(prompt('<Video 1>'), null)).not.toMatch(/reference video/)
  })
})

describe('sections', () => {
  const text = 'MOTION: The person waves.\nCAMERA: Static.\nCUTS: No cuts.\nAPPEARANCE: Red coat.\nSETTING: A kitchen.'
  const pick = (extra) => selectSections(text, { ...video, ...extra })
  it('sends only what "take" asks for', () => {
    expect(pick({ take: 'motion' })).toBe('Motion: The person waves.')
    expect(pick({ take: 'camera' })).toBe('Camera: Static.')
    expect(pick({ take: 'cuts' })).toBe('Cuts: No cuts.')
    expect(pick({ take: 'all' })).not.toMatch(/coat|kitchen/)
  })
  it('adds look and setting only when switched on, and says so to the writer', () => {
    expect(pick({ take: 'motion', keepLook: true })).toBe('Motion: The person waves. Appearance: Red coat.')
    expect(pick({ take: 'motion', keepSetting: true })).toBe('Motion: The person waves. Setting: A kitchen.')
    expect(buildRefVideoBlock({ ...video, take: 'motion', keepLook: true }, 'x')).toContain('take: subject motion and action, appearance and clothing, preservation:')
    expect(buildRefVideoBlock({ ...video, take: 'motion' }, 'x')).not.toContain('appearance')
  })
  it('reads markdown, mixed-case and one-line labels', () => {
    expect(splitSections('Sure!\n**Motion:** a\n## Camera: b\n- cuts: c\n**APPEARANCE**: d\nSetting: e')).toEqual({ motion: 'a', camera: 'b', cuts: 'c', appearance: 'd', setting: 'e' })
    expect(splitSections(text.replace(/\n/g, ' ')).motion).toBe('The person waves.')
    expect(splitSections('MOTION: the camera: it pans. CAMERA: b CUTS: c APPEARANCE: d SETTING: e').motion).toBe('the camera: it pans.')
  })
  it('sends nothing when a section label is missing', () => {
    expect(selectSections('A woman in a red coat waves.', video)).toBe('')
    expect(selectSections(text.replace('APPEARANCE:', ''), { ...video, take: 'motion' })).toBe('')
  })
})

describe('reuse', () => {
  const meta = { h1: { captions: { [VIDEO_CAPTION_KEY]: ' full text ', 'video:camera': 'old' } }, h2: { captions: { 'video:all': 'old' } } }
  it('finds the one full description per clip; old per-take ones are ignored', () => {
    expect(knownVideoDescription(meta, 'h1')).toBe('full text')
    expect(knownVideoDescription(meta, 'h2')).toBe('')
  })
  it('lists each clip once, the saved item winning over history', () => {
    const v = (hash, extra = {}) => ({ hash, url: `/api/blob/${hash}`, fileName: `${hash}.mp4`, ...extra })
    const rows = collectVideos(
      [{ ts: 30, refVideo: v('a') }, { ts: 20, refVideo: v('b', { take: 'cuts' }) }, { ts: 10, refVideo: v('b') }, { ts: 5, refVideo: null }],
      [{ ...v('a'), id: 'lib1', ts: 1 }],
    )
    expect(rows.map(r => [r.hash, r.libraryId, r.take])).toEqual([['b', null, 'cuts'], ['a', 'lib1', 'all']])
  })
})
