import { describe, it, expect } from 'vitest'
import { chainPlan, chainPlanStale, chainMessageBlock, clampChainSeconds, continuesPrevious } from '../src/chainTiming'

const shot = (scene_id, location_id, duration, extra = {}) => ({ scene_id, location_id, duration, ...extra })

describe('chain timing', () => {
  const shots = [shot(1, 'l1', 7), shot(1, 'l1', 7), shot(2, 'l1', 7), shot(2, 'l2', 12)]

  it('restarts the chain at a new scene or location', () => {
    expect([0, 1, 2, 3].map(i => continuesPrevious(shots, i))).toEqual([false, true, false, false])
  })

  it('generates enough frames to deliver the planned seconds after trimming', () => {
    for (const [i, s] of shots.entries()) {
      const p = chainPlan(shots, i)
      expect((p.lengthFrames - 5) % 17).toBe(0)
      const delivered = p.lengthFrames - p.dropFrames - (p.continues ? p.contextFrames : 0)
      expect(delivered).toBeGreaterThanOrEqual(s.duration * 24)
      expect(delivered).toBeLessThan(s.duration * 24 + 17)
    }
  })

  it('gives the visible window on the generated timeline', () => {
    expect(chainPlan(shots, 0)).toMatchObject({ lengthFrames: 192, startSec: 0, endSec: 7.29 })
    expect(chainPlan(shots, 1)).toMatchObject({ lengthFrames: 209, startSec: 0.92, endSec: 8 })
  })

  it('caps delivered seconds at 12', () => {
    expect(clampChainSeconds(15)).toBe(12)
    expect(clampChainSeconds(2)).toBe(4)
    expect(chainPlan([shot(1, 'l1', 15)], 0).lengthFrames).toBe(chainPlan([shot(1, 'l1', 12)], 0).lengthFrames)
  })

  it('flags a prompt written for another position or length', () => {
    const a = chainPlan(shots, 0), b = chainPlan(shots, 1)
    expect(chainPlanStale(a, a)).toBe(false)
    expect(chainPlanStale(a, b)).toBe(true)
    expect(chainPlanStale(null, a)).toBe(true)
    expect(chainPlanStale(a, null)).toBe(true)
    expect(chainPlanStale(null, null)).toBe(false)
  })

  it('flags a continuing clip whose predecessor changed, even at the same length', () => {
    const a = shot(1, 'l1', 7, { end_state: 'at the door' }), b = shot(1, 'l1', 7)
    const written = chainPlan([a, b], 1)
    const inserted = shot(1, 'l1', 7, { end_state: 'at the window' })
    expect(chainPlanStale(written, chainPlan([a, inserted, b], 2))).toBe(true)
    expect(chainPlanStale(written, chainPlan([{ ...a, end_state: 'seated' }, b], 1))).toBe(true)
    expect(chainPlanStale(written, chainPlan([a, b], 1))).toBe(false)
  })

  it('describes the previous ending only for a continuing clip', () => {
    const prev = shot(1, 'l1', 7, { end_state: 'hand on the latch', camera_framing: 'Medium', camera_movement: 'Slow push in' })
    expect(chainMessageBlock(chainPlan(shots, 1), prev)).toContain('state at the join: hand on the latch')
    expect(chainMessageBlock(chainPlan(shots, 0), null)).toContain('starts a new chain')
  })
})
