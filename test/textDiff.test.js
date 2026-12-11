import { describe, it, expect } from 'vitest'
import { wordDiff, foldSame, promptDiff } from '../src/textDiff'

describe('wordDiff', () => {
  it('keeps common words and groups a change as removed then added', () => {
    expect(wordDiff('she slowly turns around', 'she quickly spins around')).toEqual([
      { type: 'same', text: 'she' },
      { type: 'del', text: 'slowly turns' },
      { type: 'add', text: 'quickly spins' },
      { type: 'same', text: 'around' },
    ])
  })
  it('handles an empty side and ignores whitespace', () => {
    expect(wordDiff('', 'a b')).toEqual([{ type: 'add', text: 'a b' }])
    expect(wordDiff('a  b\n', 'a b')).toEqual([{ type: 'same', text: 'a b' }])
  })
})

describe('foldSame', () => {
  it('shortens long unchanged stretches around the changes', () => {
    const long = Array.from({ length: 30 }, (_, i) => `w${i}`).join(' ')
    const [same, add] = foldSame([{ type: 'same', text: long }, { type: 'add', text: 'x' }], 2)
    expect(same.text).toBe('… w28 w29')
    expect(add.text).toBe('x')
  })
})

describe('promptDiff', () => {
  const prompt = (detail, sound = 'rain', summary = 's') => `summary: ${summary}\ndetailed_description: ${detail}\noverall_soundscape: ${sound}\nnon_diegetic_music: N/A`
  it('is empty for the same prompt', () => {
    expect(promptDiff(prompt('she waits'), prompt('she waits'))).toEqual([])
  })
  it('lists only the changed sections', () => {
    expect(promptDiff(prompt('she waits'), prompt('she waves')).map((s) => s.label)).toEqual(['Description'])
    expect(promptDiff(prompt('a', 'rain'), prompt('a', 'wind')).map((s) => s.label)).toEqual(['Soundscape'])
  })
  it('falls back to the whole text for a change elsewhere', () => {
    expect(promptDiff(prompt('a', 'rain', 'one'), prompt('a', 'rain', 'two')).map((s) => s.label)).toEqual(['Prompt'])
  })
})
