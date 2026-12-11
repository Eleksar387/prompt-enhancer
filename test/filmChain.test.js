import { describe, it, expect } from 'vitest'
import { newFilm, addClip, removeLastClip, removeTake, canDeleteTake, canDeleteClip, chooseTake, updateClip, takeChain, sendBlocker, clipPlan, filmMessageBlock, filmShotIssues, filmOneShotFix, seenFrameTimes, chosenVideos } from '../src/filmChain'

const take = (id, prompt = 'detailed_description: [Shot 1] She sits.') => ({ id, prompt, video: { filename: `${id}.mp4`, subfolder: 'video' } })
const rendered = (film, i, id) => chooseTake(updateClip(film, i, { takes: [take(id)] }), i, id)

describe('film chain', () => {
  it('deletes unused takes anywhere, the kept one only on the last clip', () => {
    let film = addClip(rendered(newFilm('f'), 0, 'a'))
    film = updateClip(film, 0, { takes: [take('a'), take('b')], seen: 'x' })
    expect(canDeleteTake(film, 0, 'a')).toBe(false)
    expect(canDeleteTake(film, 0, 'b')).toBe(true)
    expect(removeTake(film, 0, 'b').clips[0]).toMatchObject({ chosen: 'a', seen: 'x' })
    const one = removeLastClip(film)
    expect(canDeleteTake(one, 0, 'a')).toBe(true)
    expect(removeTake(one, 0, 'a').clips[0]).toMatchObject({ chosen: null, seen: '' })
    expect(canDeleteClip(one)).toBe(false)
    expect(removeLastClip(one)).toBe(one)
    expect(canDeleteClip(film)).toBe(true)
    expect(canDeleteClip(updateClip(film, 1, { takes: [{ id: 'p', video: null, error: '' }] }))).toBe(false)
  })

  it('starts with one 192-frame clip and keeps continuing clips at 192', () => {
    let film = newFilm('abc-123')
    expect(film.id).toBe('abc123')
    expect(clipPlan(film.clips[0]).lengthFrames).toBe(192)
    expect(addClip(film)).toBe(film) // nothing chosen yet
    film = addClip(rendered(film, 0, 'a'))
    expect(film.clips[1]).toMatchObject({ scene: 1, pos: 2, seconds: 6 })
    expect(clipPlan(film.clips[1]).lengthFrames).toBe(192)
    expect(removeLastClip(film).clips).toHaveLength(1)
  })

  it('loads the previous slot when continuing, and restarts in a new scene on a cut', () => {
    const one = rendered(newFilm('f'), 0, 'a')
    const cont = addClip(one)
    expect(takeChain(cont, 1, 7)).toMatchObject({ continues: true, index: 2, seed: 7, from: 'h3_context_pe/film-f/scene-1/clip_00001.safetensors' })
    const cut = addClip(one, { continues: false })
    expect(cut.clips[1]).toMatchObject({ scene: 2, pos: 1 })
    expect(takeChain(cut, 1, 7)).not.toHaveProperty('from')
    expect(takeChain(one, 0, 1)).toMatchObject({ continues: false, index: 1 })
  })

  it('marks later clips of the scene stale when another take is chosen', () => {
    let film = rendered(addClip(rendered(newFilm('f'), 0, 'a')), 1, 'b')
    film = updateClip(film, 0, { takes: [take('a'), take('c')], seen: 'x' })
    const again = chooseTake(film, 0, 'c')
    expect(again.clips[1].stale).toBe(true)
    expect(again.clips[0].seen).toBe('')
    expect(chooseTake(film, 0, 'a').clips[1].stale).toBe(false)
    expect(chosenVideos(film).map((v) => v.filename)).toEqual(['a.mp4', 'b.mp4'])
  })

  it('blocks a continuing clip whose predecessor is not chosen', () => {
    let film = addClip(rendered(newFilm('f'), 0, 'a'))
    expect(sendBlocker(film, 1)).toBe('')
    film = updateClip(film, 0, { chosen: null })
    expect(sendBlocker(film, 1)).toMatch(/clip 1 first/)
  })

  it('tells the writer what happened, what was seen and what the user wants', () => {
    let film = { ...newFilm('f'), goal: 'they leave' }
    expect(filmMessageBlock(film, 0)).toMatch(/first clip/)
    film = addClip(rendered(film, 0, 'a'))
    film = updateClip(updateClip(film, 0, { seen: 'She is standing.' }), 1, { direction: 'she waves' })
    const msg = filmMessageBlock(film, 1)
    expect(msg).toContain('Clip 1: [Shot 1] She sits.')
    expect(msg).toContain('She is standing.')
    expect(msg).toContain('she waves')
    expect(msg).toContain('they leave')
    expect(msg).toContain('CONTINUES')
  })

  it('keeps "cut" out of its own wording', () => {
    const first = { ...newFilm('f'), goal: 'they leave' }
    const one = rendered(first, 0, 'a')
    for (const msg of [filmMessageBlock(first, 0), filmMessageBlock(addClip(one), 1), filmMessageBlock(addClip(one, { continues: false }), 1)]) {
      expect(msg).not.toMatch(/\bcuts?\b/i)
    }
  })

  it('flags a second shot and the word "cut" in the description only', () => {
    const two = 'detailed_description: [Shot 1] (0.00–4.00s) She sits. At 4.00s, the camera cuts to [Shot 2] (4.00–8.00s) her hand.'
    expect(filmShotIssues(two)).toEqual(['more than one shot', 'the word "cut"'])
    const fine = 'subject_definitions: <Subject 1> wears a dress with a deep cut.\ndetailed_description: [Shot 1] (0.00–8.00s) She, in a low-cut dress, says <d>[English] Cut it out.</d> by a sign reading "CUT".'
    expect(filmShotIssues(fine)).toEqual([])
    expect(filmOneShotFix(newFilm('f').clips[0])).toContain('[Shot 1] (0.00–8.00s)')
  })

  it('samples mostly near the end', () => {
    const t = seenFrameTimes(6)
    expect(t[0]).toBe(0)
    expect(t[t.length - 1]).toBe(5.95)
    expect(t.filter((x) => x > 4)).toHaveLength(3)
  })
})
