// The bridge reads a manifest clip's references and voices by position, so their
// order must match the "Image N" / "Audio N" numbering of the prompt text.

import { describe, it, expect } from 'vitest'
import { buildExportFiles } from '../src/components/scriptwriter/exportBundle.js'

const ref = (hash, name, extra = {}) => ({ hash, base64: 'AAAA', mediaType: 'image/png', fileName: `${name}.png`, note: name, caption: name, role: 'subject_identity', preserve: 'exact', ...extra })
const voice = (id) => ({ id, base64: 'AAAA', mediaType: 'audio/mpeg', characterId: '' })
const refs = [ref('a', 'alpha'), ref('b', 'bravo'), ref('c', 'charlie')]
const voices = [voice('v1'), voice('v2')]

const build = (extra = {}) => buildExportFiles({
  script: { title: 'Two Clips', characters: [], locations: [], scenes: [{ id: 's1', title: 'One' }] },
  directorsCut: { shots: [{ shot_number: 1, scene_id: 's1', duration: 7 }, { shot_number: 2, scene_id: 's1', duration: 5 }] },
  // clip 1 has no prompt: clip 2 must still get its own references
  finalPrompts: [{ shotNumber: 1, text: '' }, { shotNumber: 2, sceneTitle: 'One', text: 'prompt two' }],
  framePrompts: [], refImages: refs, voiceRefs: voices,
  promptTarget: 'minimax_h3', aspectRatio: 'land169', chainOn: false, megapixels: 0.25,
  loras: [], refMods: [], activeRefModIds: [], timestamp: 'T',
  clipHeader: (p) => `clip ${p.shotNumber}`,
  clipRefsFor: (i) => (i === 1 ? [refs[2], refs[0]] : [refs[1]]),
  voicesForShot: () => [{ ...voices[1], speaker: 'B' }, { ...voices[0], speaker: 'A' }],
  shotDialogues: () => [], voiceName: () => '', shotAnchors: () => [],
  loraIdsForShot: () => [], loraOverridesForShot: () => ({}),
  ...extra,
})

describe('buildExportFiles', () => {
  it('keeps each clip’s reference and voice order, and only names files it wrote', () => {
    const { files, manifest, runLabel } = build()
    expect(runLabel).toBe('Two-Clips-video-minimax-T')
    expect(manifest.clips).toHaveLength(1)
    const clip = manifest.clips[0]
    expect(clip.clipNumber).toBe(2)
    expect(clip.references.map(r => r.file)).toEqual(['references/charlie.png', 'references/alpha.png'])
    expect(clip.voices.map(v => v.speaker)).toEqual(['B', 'A'])
    const paths = files.map(f => f.path)
    for (const f of [...clip.references, ...clip.voices]) expect(paths).toContain(f.file)
    expect(paths).toContain(clip.promptFile)
    expect(paths).toEqual(expect.arrayContaining(['manifest.json', 'prompts.md', 'references.md', 'script.json', 'README.md', 'director/timeline.json']))
  })

  it('leaves out the H3-only parts for LTX', () => {
    const { files, manifest } = build({ promptTarget: 'ltx' })
    expect(manifest.clips[0].references).toEqual([])
    expect(manifest.clips[0].voices).toEqual([])
    expect(files.map(f => f.path)).not.toContain('director/timeline.json')
  })
})
