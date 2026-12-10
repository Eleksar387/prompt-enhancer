import { describe, it, expect } from 'vitest'
import { canHaveVoice, assignVoice } from '../src/voiceBinding'
import { bindAudioToSubjects } from '../src/manualH3'
import { buildAudioBlock } from '../src/refmods'
import { buildSingleDirectorTimeline } from '../src/directorExport'

const OTHERS = ['wardrobe', 'product_object', 'environment', 'style', 'pose_composition']

describe('canHaveVoice', () => {
  it('allows only Subject / Identity, which is also the unset default', () => {
    expect(canHaveVoice('subject_identity')).toBe(true)
    expect(canHaveVoice(undefined)).toBe(true)
    for (const role of OTHERS) expect(canHaveVoice(role)).toBe(false)
  })
})

describe('assignVoice', () => {
  const audios = [{ id: '1', subjectRef: 'a' }, { id: '2', subjectRef: null }]
  it('moves a key to the picked audio', () => {
    expect(assignVoice(audios, 'a', '2').map(a => a.subjectRef)).toEqual([null, 'a'])
  })
  it('moves an audio to a new key', () => {
    expect(assignVoice(audios, 'refmod:x', '1').map(a => a.subjectRef)).toEqual(['refmod:x', null])
  })
  it('clears the key for an empty pick', () => {
    expect(assignVoice(audios, 'a', '').map(a => a.subjectRef)).toEqual([null, null])
  })
})

describe('old bindings to a non-identity reference are ignored', () => {
  const audios = [{ fileName: 'v.mp3', subjectRef: 'h' }]
  const image = (role) => ({ hash: 'h', role, base64: 'QUJD', mediaType: 'image/jpeg', fileName: 'i.jpg' })

  it.each(OTHERS)('%s', (role) => {
    expect(bindAudioToSubjects([image(role)], audios)).toEqual([null])
    expect(buildAudioBlock(audios, { refs: [image(role)] })).not.toContain('for the subject in')
    const { timeline } = buildSingleDirectorTimeline({ refImages: [image(role)], refAudios: audios, voiceFiles: ['voice-reference-1.mp3'] })
    expect(JSON.stringify(timeline)).not.toContain('voice-reference-1.mp3')
  })
})
