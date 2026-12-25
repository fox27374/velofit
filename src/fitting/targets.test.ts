import { describe, expect, it } from 'vitest'
import { ANGLES, nextStep, TARGETS, verdict } from './targets'

describe('verdict', () => {
  it.each([
    [30, 'in range'],
    [40, 'in range'],
    [40.4, 'in range'],
    [40.6, 'slightly high'],
    [45, 'slightly high'],
    [46, 'too high'],
    [29, 'slightly low'],
    [25, 'slightly low'],
    [24, 'too low'],
  ])('calls %s against 30-40 %s', (value, expected) => {
    expect(verdict(value, [30, 40])).toBe(expected)
  })
})

describe('nextStep', () => {
  const good = { knee: 35, torso: 45, elbow: 160, hipTop: 50, hipBottom: 95 }

  it('changes nothing when every scored angle is in range', () => {
    expect(nextStep(good, 'road')).toEqual({ first: null, later: [] })
  })

  it('sends the rider to the saddle first and keeps the rest for later', () => {
    const { first, later } = nextStep({ ...good, elbow: 178, torso: 30, knee: 50 }, 'road')
    expect(first?.key).toBe('knee')
    expect(later.map((l) => l.key)).toEqual(['torso', 'elbow'])
  })

  it('raises a low saddle and lowers a high one', () => {
    expect(nextStep({ ...good, knee: 50 }, 'road').first?.text).toMatch(/too low\. Raise/)
    expect(nextStep({ ...good, knee: 20 }, 'road').first?.text).toMatch(/too high\. Lower/)
  })

  it('raises the bars for a rider bent too far down', () => {
    expect(nextStep({ ...good, torso: 30 }, 'road').first?.text).toMatch(/Raise them/)
  })

  it('ignores angles that are hidden or not scored', () => {
    expect(nextStep({ ...good, elbow: null, hipBottom: 10 }, 'road').first).toBeNull()
    expect(nextStep({ knee: 35, torso: 20, elbow: 100, hipTop: 5, hipBottom: 5 }, 'triathlon').first).toBeNull()
  })

  it('has advice for every scored angle, in both directions', () => {
    for (const discipline of ['road', 'triathlon'] as const) {
      for (const { key } of ANGLES) {
        if (!TARGETS[discipline][key].range) continue
        for (const value of [0, 180]) {
          const only = { knee: null, torso: null, elbow: null, hipTop: null, hipBottom: null, [key]: value }
          expect(nextStep(only, discipline).first?.key).toBe(key)
        }
      }
    }
  })
})
