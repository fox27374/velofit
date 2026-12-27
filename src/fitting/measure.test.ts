import { describe, expect, it } from 'vitest'
import { FitError, type Frame, measure, type Point } from './measure'

/**
 * A rider calculated from known lengths: a crank turning around the origin,
 * the ankle a fixed way off the pedal, and a thigh and shank that meet at the
 * knee. Every expected angle follows from the same geometry by hand.
 */
const CRANK = 100
const THIGH = 260
const SHANK = 250
const HIP = { x: -120, y: -420 }
const ANKLE_FROM_PEDAL = { x: -30, y: -40 }
const TORSO = { length: 300, angle: 45 }
const SHOULDER_WIDTH = 240
const ELBOW = 160

const rad = (d: number) => (d * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI

type Options = {
  rpm?: (t: number) => number
  facing?: 'left' | 'right'
  /** Seconds before the rider starts and after they stop pedaling. */
  from?: number
  to?: number
  jitter?: number
  /** Squeezes everything sideways, as seen by a camera that is not square to the bike. */
  squeeze?: number
  /** How far the ankle moves forward at the back of the stroke, where the toes point down. */
  toesDown?: number
  /** How far a low camera moves the far shoulder down in the picture. */
  farShoulderDown?: number
  hide?: number[]
  lost?: (t: number) => boolean
  drift?: number
  fps?: number
}

/** Where the leg is when the crank points `turn` radians past forward. */
function leg(turn: number, toesDown = 0) {
  const ankle = {
    x: CRANK * Math.cos(turn) + ANKLE_FROM_PEDAL.x + (toesDown * (1 - Math.cos(turn))) / 2,
    y: CRANK * Math.sin(turn) + ANKLE_FROM_PEDAL.y,
  }
  const reach = Math.hypot(ankle.x - HIP.x, ankle.y - HIP.y)
  const down = Math.atan2(ankle.y - HIP.y, ankle.x - HIP.x)
  const lift = Math.acos((THIGH ** 2 + reach ** 2 - SHANK ** 2) / (2 * THIGH * reach))
  const thigh = down - lift
  return {
    ankle,
    knee: { x: HIP.x + THIGH * Math.cos(thigh), y: HIP.y + THIGH * Math.sin(thigh) },
    flexion: 180 - deg(Math.acos((THIGH ** 2 + SHANK ** 2 - reach ** 2) / (2 * THIGH * SHANK))),
    // The torso rises forward at 45°, the thigh drops forward.
    hip: TORSO.angle + deg(thigh),
  }
}

function rider({
  rpm = () => 90,
  facing = 'left',
  from = 0,
  to = Infinity,
  jitter = 0,
  squeeze = 1,
  toesDown = 0,
  farShoulderDown = 0,
  hide = [],
  lost = () => false,
  drift = 0,
  fps = 30,
}: Options = {}) {
  let seed = 1
  const noise = () => {
    seed = (seed * 16807) % 2147483647
    return (seed / 2147483647 - 0.5) * 2 * jitter
  }
  const turnAt = (t: number) => {
    let turn = 0
    for (let s = from; s < Math.min(t, to); s += 0.005) turn += (rpm(s) / 60) * 2 * Math.PI * 0.005
    return turn
  }
  return async (asked: number): Promise<Frame> => {
    const t = Math.floor(asked * fps) / fps
    if (lost(t)) return { t, points: null }
    const turn = turnAt(t)
    const near = leg(turn, toesDown)
    const far = leg(turn + Math.PI, toesDown)
    const shoulder = {
      x: HIP.x + TORSO.length * Math.cos(rad(TORSO.angle)),
      y: HIP.y - TORSO.length * Math.sin(rad(TORSO.angle)),
    }
    const elbow = { x: shoulder.x + 60, y: shoulder.y + 120 }
    const upper = Math.atan2(shoulder.y - elbow.y, shoulder.x - elbow.x)
    const wrist = {
      x: elbow.x + 130 * Math.cos(upper + rad(ELBOW)),
      y: elbow.y + 130 * Math.sin(upper + rad(ELBOW)),
    }
    const points: Point[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }))
    const side = facing === 'left' ? 0 : 1
    const put = (index: number, p: { x: number; y: number }, visibility = 1) => {
      points[index] = {
        x: 640 + (facing === 'right' ? 1 : -1) * p.x * squeeze + drift * t + noise(),
        y: 560 + p.y + noise(),
        visibility: hide.includes(index - (index % 2 === 1 ? 0 : 1)) ? 0.1 : visibility,
      }
    }
    for (const [offset, l, visibility] of [
      [side, near, 1],
      [1 - side, far, 0.7],
    ] as const) {
      // Turning the camera pulls the far shoulder out from behind the near one.
      const gap = offset === side ? 0 : (SHOULDER_WIDTH * Math.sqrt(1 - squeeze ** 2)) / squeeze
      put(11 + offset, { x: shoulder.x + gap, y: shoulder.y + (offset === side ? 0 : farShoulderDown) })
      put(13 + offset, elbow, visibility)
      put(15 + offset, wrist, visibility)
      put(23 + offset, HIP)
      put(25 + offset, l.knee, visibility)
      put(27 + offset, l.ankle, visibility)
    }
    return { t, points }
  }
}

const bottom = leg(Math.PI / 2)
const top = leg(-Math.PI / 2)

async function failure(sample: ReturnType<typeof rider>, duration = 30) {
  const error = await measure(sample, duration).catch((e) => e)
  expect(error).toBeInstanceOf(FitError)
  return (error as FitError).reason
}

describe('measure', () => {
  for (const facing of ['left', 'right'] as const) {
    it(`finds the known angles of a rider facing ${facing}`, async () => {
      const m = await measure(rider({ facing }), 20)
      expect(m.side).toBe(facing)
      expect(m.cadence).toBeCloseTo(90, 0)
      expect(Math.abs(m.angles.knee! - bottom.flexion)).toBeLessThan(1.5)
      expect(Math.abs(m.angles.hipBottom! - bottom.hip)).toBeLessThan(2.5)
      expect(Math.abs(m.angles.hipTop! - top.hip)).toBeLessThan(2.5)
      expect(m.angles.torso).toBeCloseTo(TORSO.angle, 1)
      expect(m.angles.elbow).toBeCloseTo(ELBOW, 1)
    })
  }

  it.each([45, 60, 75, 105])('works at %i rpm', async (rpm) => {
    const m = await measure(rider({ rpm: () => rpm }), 30)
    expect(Math.abs(m.cadence - rpm)).toBeLessThan(2)
    expect(Math.abs(m.angles.knee! - bottom.flexion)).toBeLessThan(2)
  })

  it('picks stills at the clock positions they claim', async () => {
    const m = await measure(rider({ facing: 'right' }), 20)
    const ankle = (f: Frame) => f.points![28]
    const centre = { x: 640 + ANKLE_FROM_PEDAL.x, y: 560 + ANKLE_FROM_PEDAL.y }
    expect(ankle(m.stills.bottom).y - centre.y).toBeGreaterThan(0.93 * CRANK)
    expect(centre.y - ankle(m.stills.top).y).toBeGreaterThan(0.93 * CRANK)
    expect(ankle(m.stills.front).x - centre.x).toBeGreaterThan(0.93 * CRANK)
  })

  it('survives landmark jitter, dropped frames and a slowly moving camera', async () => {
    const m = await measure(rider({ jitter: 5, drift: 3, lost: (t) => Math.round(t * 30) % 41 === 0 }), 30)
    expect(Math.abs(m.angles.knee! - bottom.flexion)).toBeLessThan(4)
    expect(Math.abs(m.angles.torso! - TORSO.angle)).toBeLessThan(2)
  })

  it('ignores getting on, settling in and coasting at the end', async () => {
    const m = await measure(rider({ from: 6, to: 18, lost: (t) => t < 3 }), 30)
    expect(m.strokes).toBeGreaterThanOrEqual(5)
    for (const still of Object.values(m.stills)) {
      expect(still.t).toBeGreaterThan(6)
      expect(still.t).toBeLessThan(18)
    }
    expect(Math.abs(m.angles.knee! - bottom.flexion)).toBeLessThan(2)
  })

  it('uses the steady part of a ride that starts at a changing cadence', async () => {
    const m = await measure(rider({ rpm: (t) => (t < 10 ? (Math.floor(t * 0.8) % 2 ? 45 : 100) : 80) }), 30)
    expect(Math.abs(m.cadence - 80)).toBeLessThan(3)
  })

  it('never reads past the first minute', async () => {
    const asked: number[] = []
    const sample = rider({ from: 1000 })
    await measure((t) => (asked.push(t), sample(t)), 300).catch(() => {})
    expect(Math.max(...asked)).toBeLessThan(60)
  })

  it('stops reading once it has enough strokes, and reports rising progress up to 1', async () => {
    let reads = 0
    const progress: number[] = []
    const sample = rider()
    await measure((t) => (reads++, sample(t)), 60, (share) => progress.push(share))
    expect(reads).toBeLessThan(250)
    expect(progress).toEqual([...progress].sort((a, b) => a - b))
    expect(progress.at(-1)).toBe(1)
  })

  it('does not blame the camera when toes pointing down narrow the path of the ankle', async () => {
    const m = await measure(rider({ facing: 'right', toesDown: 110 }), 20)
    expect(Math.abs(m.angles.knee! - leg(Math.PI / 2, 110).flexion)).toBeLessThan(2)
  })

  it.each(['left', 'right'] as const)('notices a camera below the hip, rider facing %s', async (facing) => {
    expect((await measure(rider({ facing, farShoulderDown: 96 }), 20)).cameraLow).toBe(true)
    expect((await measure(rider({ facing, farShoulderDown: 24 }), 20)).cameraLow).toBe(false)
  })

  it('leaves out the elbow when the wrist is hidden', async () => {
    const m = await measure(rider({ hide: [15] }), 20)
    expect(m.angles.elbow).toBeNull()
    expect(m.angles.knee).not.toBeNull()
  })

  it('says what is wrong instead of giving numbers', async () => {
    expect(await failure(rider(), 3)).toBe('short')
    expect(await failure(rider({ lost: () => true }))).toBe('nobody')
    expect(await failure(rider({ hide: [27] }))).toBe('hidden')
    expect(await failure(rider({ squeeze: 0.3 }))).toBe('not-side-on')
    expect(await failure(rider({ from: 1000 }))).toBe('unsteady')
    expect(await failure(rider({ from: 1000, jitter: 8 }))).toBe('unsteady')
    expect(await failure(rider({ to: 2.5 }))).toBe('unsteady')
    expect(await failure(rider({ rpm: () => 30 }))).toBe('unsteady')
    expect(await failure(rider({ rpm: () => 130 }))).toBe('unsteady')
    expect(await failure(rider({ rpm: (t) => (Math.floor(t * 0.8) % 2 ? 45 : 105) }))).toBe('unsteady')
  })

  it('passes on a cancel from the frame source', async () => {
    const stop = new DOMException('stopped', 'AbortError')
    await expect(measure(() => Promise.reject(stop), 20)).rejects.toBe(stop)
  })
})
