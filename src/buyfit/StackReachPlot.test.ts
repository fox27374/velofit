import { describe, expect, it } from 'vitest'
import { legHint, mergeDots, ticks } from './StackReachPlot'

const pt = (x: number, y: number, item = `${x},${y}`) => ({ x, y, item })

describe('ticks', () => {
  it('gives round values inside the range', () => {
    expect(ticks(377, 405, 6)).toEqual([380, 385, 390, 395, 400, 405])
    expect(ticks(553, 618, 6)).toEqual([560, 580, 600])
  })
})

describe('mergeDots', () => {
  it('keeps dots that do not overlap', () => {
    expect(mergeDots([pt(100, 100), pt(120, 100)])).toHaveLength(2)
  })

  it('merges overlapping dots at their average position', () => {
    const [dot, ...rest] = mergeDots([pt(100, 100, 'a'), pt(110, 100, 'b')])
    expect(rest).toEqual([])
    expect(dot).toMatchObject({ x: 105, y: 100, items: ['a', 'b'] })
  })

  it('loses no bike and leaves no two dots overlapping in a crowd', () => {
    const points = Array.from({ length: 60 }, (_, i) => pt((i * 37) % 200, (i * 53) % 150, `${i}`))
    const dots = mergeDots(points)
    expect(dots.flatMap((d) => d.items).sort()).toEqual(points.map((p) => p.item).sort())
    for (const a of dots)
      for (const b of dots)
        if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(a.r + b.r)
  })
})

describe('legHint', () => {
  it('says nothing for typical or unknown legs', () => {
    for (const p of ['typical', null, undefined] as const) expect(legHint(p)).toBeNull()
  })

  it('points long legs to the upper left and short legs to the lower right', () => {
    expect(legHint('long')).toMatch(/^Long legs:.*upper left.*more stack, less reach/)
    expect(legHint('short')).toMatch(/^Short legs:.*lower right.*less stack, more reach/)
  })
})
