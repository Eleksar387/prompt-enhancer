// No DOM in this test setup, so this only covers what is rendered; opening and
// closing the full-size view is checked in a real browser.
import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import FilmPanel from '../src/components/FilmPanel.jsx'
import { defaultCompare } from '../src/components/TakeCompare.jsx'

const take = { id: 't1', seed: 1, video: { filename: 'a.mp4', subfolder: '' } }
const film = { id: 'f1', title: '', goal: '', clips: [{ scene: 1, pos: 1, seconds: 7, direction: '', takes: [take], chosen: null, seen: '' }] }
const render = (joined) => renderToStaticMarkup(
  <FilmPanel api={{ film, films: [], index: 0, busy: '', error: '', joined }} comfyUrl="http://127.0.0.1:8188" takeCount={1} />,
)

describe('FilmPanel delete', () => {
  const html = (clips, at = 0) => renderToStaticMarkup(
    <FilmPanel api={{ film: { ...film, clips }, films: [], index: at, busy: '', error: '', joined: null }} comfyUrl="x" takeCount={1} />,
  )
  const kept = { ...film.clips[0], chosen: 't1' }
  const next = { ...film.clips[0], pos: 2, takes: [] }

  it('offers it per take, and per clip only on a last clip that is not the only one', () => {
    expect(html([kept])).toContain('🗑 Delete')
    expect(html([kept])).not.toContain('Delete clip')
    expect(html([kept, next], 1)).toContain('Delete clip 2')
  })
  it('locks the kept take of an earlier clip', () => {
    expect(html([kept, next])).toContain('Delete the later clips first')
    expect(html([kept, next])).not.toContain('Delete clip')
  })
})

describe('FilmPanel new seed', () => {
  it('offers it on every take with a prompt, failed ones included', () => {
    const takes = [{ ...take, prompt: 'a' }, { id: 't2', seed: 2, prompt: 'b', error: 'boom' }, { id: 't3', seed: 3 }]
    const html = renderToStaticMarkup(
      <FilmPanel api={{ film: { ...film, clips: [{ ...film.clips[0], takes }] }, films: [], index: 0, busy: '', error: '', joined: null }} comfyUrl="x" takeCount={1} />,
    )
    expect(html.match(/🎲 New seed<\/button>/g)).toHaveLength(2)
  })
})

describe('FilmPanel full-size view', () => {
  it('offers it on every take', () => {
    const html = render(null)
    expect(html.match(/⤢ Full size/g)).toHaveLength(1)
    expect(html).toContain('Double-click for full size')
  })
  it('offers it on the joined film too', () => {
    expect(render({ filename: 'film.mp4', subfolder: '' }).match(/⤢ Full size/g)).toHaveLength(2)
  })
})

describe('FilmPanel compare', () => {
  const html = (takes) => renderToStaticMarkup(
    <FilmPanel api={{ film: { ...film, clips: [{ ...film.clips[0], takes }] }, films: [], index: 0, busy: '', error: '', joined: null }} comfyUrl="x" takeCount={1} />,
  )
  it('is offered from two rendered takes on', () => {
    expect(html([take, { id: 't2', seed: 2 }])).not.toContain('Compare takes')
    expect(html([take, { ...take, id: 't2' }])).toContain('⇆ Compare takes')
  })
  it('labels takes by prompt', () => {
    const out = html([{ ...take, prompt: 'a' }, { ...take, id: 't2', prompt: 'b c' }, { ...take, id: 't3', prompt: ' a ' }, { ...take, id: 't5', prompt: 'b\n\nc' }, { ...take, id: 't4' }])
    expect([...out.matchAll(/Prompt (.) · seed/g)].map((m) => m[1])).toEqual(['A', 'B', 'A', 'B', '?'])
  })
})

describe('defaultCompare', () => {
  const takes = ['a', 'b', 'c', 'd'].map((id) => ({ id, video: {} })).concat({ id: 'e' })
  it('shows the kept take and the newest others, in take order', () => {
    expect(defaultCompare(takes, 'a')).toEqual(['a', 'c', 'd'])
    expect(defaultCompare(takes, null)).toEqual(['b', 'c', 'd'])
  })
})
