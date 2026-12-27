/**
 * From pose landmarks to fit angles. Knows nothing about video or MediaPipe:
 * it asks for the frame at a moment and gets landmarks back, so the whole
 * analysis can be tested against a calculated rider.
 */

export type Point = { x: number; y: number; visibility: number }
/** `points` are the 33 BlazePose landmarks in picture pixels, y down; null when nobody was found. */
export type Frame = { t: number; points: Point[] | null }
export type Side = 'left' | 'right'
export type Position = 'bottom' | 'front' | 'top'
export type AngleKey = 'knee' | 'torso' | 'elbow' | 'hipTop' | 'hipBottom'

export type Measurement = {
  /** The side of the body the camera sees. */
  side: Side
  strokes: number
  cadence: number
  /** Degrees, median across strokes; null when the joints were hidden too often. */
  angles: Record<AngleKey, number | null>
  /** The camera was well below the hip, which shifts the angles by a few degrees. */
  cameraLow: boolean
  /** The most typical frame of each position, for the pictures. */
  stills: Record<Position, Frame>
}

export type Failure =
  | 'unreadable'
  | 'model'
  | 'short'
  | 'nobody'
  | 'hidden'
  | 'not-side-on'
  | 'unsteady'

export class FitError extends Error {
  readonly reason: Failure
  constructor(reason: Failure, options?: ErrorOptions) {
    super(reason, options)
    this.reason = reason
  }
}

/** Only this much of a video is searched. */
export const SEARCH_S = 60
const COARSE_STEP_S = 0.1
const MIN_STROKES = 5
/** Enough for a stable median; the search stops here rather than reading the whole video. */
const ENOUGH_STROKES = 12
const MIN_RPM = 40
const MAX_RPM = 110
const DURATION_TOLERANCE = 0.2
const MIN_VISIBILITY = 0.5
/** A pick further from its clock position than this is not used. */
const MAX_PHASE_ERROR = Math.PI / 9
/** Half the slowest stroke, so the window around a frame always holds a full turn. */
const LOOP_HALF_WINDOW_S = 60 / MIN_RPM / 2
const FINE_STEP_S = 1 / 30

const TURN = 2 * Math.PI
/** Pedal angle in the picture, y down, rider facing right: 0 is forward, a quarter turn is down. */
const PHASE: Record<Position, number> = { bottom: Math.PI / 2, top: -Math.PI / 2, front: 0 }

export function joints(side: Side) {
  const o = side === 'left' ? 0 : 1
  return { shoulder: 11 + o, elbow: 13 + o, wrist: 15 + o, hip: 23 + o, knee: 25 + o, ankle: 27 + o }
}

export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

const degrees = (radians: number) => (radians * 180) / Math.PI
const wrap = (a: number) => a - TURN * Math.round(a / TURN)

/** The angle at `b` between `a` and `c`, 0-180. */
function interiorAngle(a: Point, b: Point, c: Point): number {
  return Math.abs(degrees(wrap(Math.atan2(a.y - b.y, a.x - b.x) - Math.atan2(c.y - b.y, c.x - b.x))))
}

const seen = (...points: Point[]) => points.every((p) => p.visibility >= MIN_VISIBILITY)

function frameAngles(points: Point[], side: Side) {
  const j = joints(side)
  const [shoulder, elbow, wrist, hip, knee, ankle] = [
    points[j.shoulder],
    points[j.elbow],
    points[j.wrist],
    points[j.hip],
    points[j.knee],
    points[j.ankle],
  ]
  const forward = (shoulder.x - hip.x) * (side === 'right' ? 1 : -1)
  return {
    knee: seen(hip, knee, ankle) ? 180 - interiorAngle(hip, knee, ankle) : null,
    torso: seen(shoulder, hip) ? degrees(Math.atan2(hip.y - shoulder.y, forward)) : null,
    elbow: seen(shoulder, elbow, wrist) ? interiorAngle(shoulder, elbow, wrist) : null,
    hip: seen(shoulder, hip, knee) ? interiorAngle(shoulder, hip, knee) : null,
  }
}

type Rider = { t: number; x: number; y: number; shank: number }
/** Centre and half size of the ankle's loop around one moment. */
type Loop = { x: number; y: number; rx: number; ry: number }
type Stroke = { start: number; end: number; at: Record<Position, number> }

/**
 * The camera sees the left side of a rider who faces left. The body is a
 * surer witness than the landmarks' visibility, which is high for both legs.
 */
function facingSide(frames: Frame[]): Side | null {
  const leans = frames.flatMap(({ points }) =>
    points && seen(points[11], points[12], points[23], points[24])
      ? [points[11].x + points[12].x - points[23].x - points[24].x]
      : [],
  )
  if (!leans.length) return null
  return median(leans) < 0 ? 'left' : 'right'
}

/** The near ankle in every frame that shows the near leg, mirrored so the rider always faces right. */
function trackAnkle(frames: Frame[], side: Side): Rider[] {
  const j = joints(side)
  return frames.flatMap(({ t, points }) => {
    if (!points || !seen(points[j.hip], points[j.knee], points[j.ankle])) return []
    const { x, y } = points[j.ankle]
    const knee = points[j.knee]
    return [{ t, x: side === 'right' ? x : -x, y, shank: Math.hypot(x - knee.x, y - knee.y) }]
  })
}

function loopAt(track: Rider[], t: number): Loop {
  const near = track.filter((r) => Math.abs(r.t - t) <= LOOP_HALF_WINDOW_S)
  const xs = near.map((r) => r.x)
  const ys = near.map((r) => r.y)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, rx: (x1 - x0) / 2, ry: (y1 - y0) / 2 }
}

const phaseOf = (r: { x: number; y: number }, loop: Loop) =>
  Math.atan2((r.y - loop.y) / (loop.ry || 1), (r.x - loop.x) / (loop.rx || 1))

/** Full pedal turns, bottom to bottom, in runs without a gap in the tracking. */
function findStrokes(track: Rider[]): { runs: Stroke[][]; loops: Loop[] } {
  const runs: Stroke[][] = []
  const loops: Loop[] = []
  let run: Stroke[] = []
  let angle = 0
  // When the pedal last passed each position, and at which count of turns.
  let passed: Partial<Record<Position, number>> = {}
  let previous: { r: Rider; phase: number } | null = null

  const endRun = () => {
    if (run.length) runs.push(run)
    run = []
    passed = {}
  }

  for (const r of track) {
    const loop = loopAt(track, r.t)
    const phase = phaseOf(r, loop)
    // Standing or fidgeting on the bike moves the ankle far less than a crank does.
    const pedalling = loop.ry > 0.2 * r.shank
    if (pedalling) loops.push(loop)
    if (!pedalling || (previous && r.t - previous.r.t > 2.5 * COARSE_STEP_S)) {
      endRun()
      previous = null
    }
    if (!pedalling) continue
    if (previous) {
      const next = angle + wrap(phase - previous.phase)
      for (const position of ['front', 'bottom', 'top'] as const) {
        const target = PHASE[position]
        const turns = Math.floor((next - target) / TURN)
        if (turns <= Math.floor((angle - target) / TURN)) continue
        const share = (turns * TURN + target - angle) / (next - angle)
        const t = previous.r.t + share * (r.t - previous.r.t)
        if (position === 'bottom') {
          const { bottom, top, front } = passed
          if (bottom !== undefined && top !== undefined && front !== undefined && bottom < top && top < front) {
            run.push({ start: bottom, end: t, at: { bottom, top, front } })
          } else if (bottom !== undefined) {
            endRun()
          }
        }
        passed[position] = t
      }
      angle = next
    } else {
      angle = phase
    }
    previous = { r, phase }
  }
  endRun()
  return { runs, loops }
}

/** The longest stretch at a normal cadence in which no stroke is far from the median. */
function steadyStretch(runs: Stroke[][]): Stroke[] {
  let best: Stroke[] = []
  for (const run of runs) {
    for (let from = 0; from < run.length; from++) {
      for (let to = from + best.length + 1; to <= run.length; to++) {
        const part = run.slice(from, to)
        const durations = part.map((s) => s.end - s.start)
        const typical = median(durations)
        const steady =
          60 / typical >= MIN_RPM &&
          60 / typical <= MAX_RPM &&
          durations.every((d) => Math.abs(d - typical) <= DURATION_TOLERANCE * typical)
        if (steady) best = part
      }
    }
  }
  return best
}

/** Why no steady pedaling was found, most basic cause first. */
function diagnose(frames: Frame[], track: Rider[], loops: Loop[]): Failure {
  if (frames.filter((f) => f.points).length < frames.length * 0.2) return 'nobody'
  if (track.length < frames.length * 0.3) return 'hidden'
  if (loops.length && notSideOn(loops, frames)) return 'not-side-on'
  return 'unsteady'
}

/**
 * Where the left shoulder is from the right one in the picture, in torso
 * lengths. Seen exactly from the side and level they line up.
 */
function shoulderGap(frames: Frame[]): { x: number; y: number } {
  const gaps = frames.flatMap(({ points }) => {
    if (!points || !seen(points[11], points[12], points[23], points[24])) return []
    const [a, b, c, d] = [points[11], points[12], points[23], points[24]]
    const torso = Math.hypot((a.x + b.x - c.x - d.x) / 2, (a.y + b.y - c.y - d.y) / 2)
    return [{ x: (a.x - b.x) / torso, y: (a.y - b.y) / torso }]
  })
  return { x: median(gaps.map((g) => g.x)), y: median(gaps.map((g) => g.y)) }
}

/**
 * From below, the far shoulder is lower in the picture: 0.32 with the phone on
 * the floor, 0.08 at hip height, for the same rider on the same bike.
 */
const filmedFromBelow = (frames: Frame[], side: Side) => shoulderGap(frames).y * (side === 'right' ? 1 : -1) > 0.2

/**
 * Seen from the front the ankle's loop is a line. Pedaling with the toes down
 * narrows it as well (0.46 on a real side-on ride), so the shoulders must agree:
 * they were 0.07 apart on that ride and 0.26 on a clip filmed at an angle.
 */
const notSideOn = (loops: Loop[], frames: Frame[]) =>
  median(loops.map((l) => l.rx / l.ry)) < 0.6 && Math.abs(shoulderGap(frames).x) > 0.2

export async function measure(
  sampleAt: (t: number) => Promise<Frame>,
  duration: number,
  onProgress: (share: number) => void = () => {},
): Promise<Measurement> {
  // Five strokes at the fastest cadence, plus the one that is cut at each end.
  if (duration < 4) throw new FitError('short')

  // Coarse: ten frames a second until enough steady strokes are found.
  const searchEnd = Math.min(duration, SEARCH_S)
  const steps = Math.floor(searchEnd / COARSE_STEP_S)
  const frames: Frame[] = []
  let side: Side = 'left'
  let track: Rider[] = []
  let loops: Loop[] = []
  let strokes: Stroke[] = []
  for (let i = 0; i < steps; i++) {
    frames.push(await sampleAt((i + 0.5) * COARSE_STEP_S))
    onProgress((0.75 * (i + 1)) / steps)
    if ((i + 1) % 20 && i + 1 < steps) continue
    side = facingSide(frames) ?? side
    track = trackAnkle(frames, side)
    const found = findStrokes(track)
    loops = found.loops
    strokes = steadyStretch(found.runs)
    if (strokes.length >= ENOUGH_STROKES) break
  }
  if (strokes.length < MIN_STROKES) throw new FitError(diagnose(frames, track, loops))
  if (notSideOn(strokes.map((s) => loopAt(track, s.at.front)), frames)) throw new FitError('not-side-on')
  strokes = strokes.slice(0, ENOUGH_STROKES)

  // Fine: per stroke, the frame closest to each clock position.
  const picks: Record<Position, { frame: Frame; angles: ReturnType<typeof frameAngles> }[]> = {
    bottom: [],
    front: [],
    top: [],
  }
  let done = 0
  for (const stroke of strokes) {
    for (const position of ['bottom', 'top', 'front'] as const) {
      const t = stroke.at[position]
      const loop = loopAt(track, t)
      let best: Frame | null = null
      let bestError = MAX_PHASE_ERROR
      for (const offset of [-FINE_STEP_S, 0, FINE_STEP_S]) {
        const frame = await sampleAt(Math.max(0, t + offset))
        const [ankle] = trackAnkle([frame], side)
        if (!ankle) continue
        const error = Math.abs(wrap(phaseOf(ankle, loop) - PHASE[position]))
        if (error <= bestError) {
          best = frame
          bestError = error
        }
      }
      if (best) picks[position].push({ frame: best, angles: frameAngles(best.points!, side) })
      onProgress(0.75 + (0.25 * ++done) / (strokes.length * 3))
    }
  }

  // Half the strokes, but never fewer than three, or a median means nothing.
  const enough = Math.max(3, strokes.length / 2)
  if (Object.values(picks).some((p) => p.length < enough)) throw new FitError('hidden')

  const across = (positions: Position[], angle: keyof ReturnType<typeof frameAngles>) => {
    const values = positions.flatMap((p) => picks[p].map((pick) => pick.angles[angle]))
    const usable = values.filter((v) => v !== null)
    return usable.length >= Math.max(3, values.length / 2) ? median(usable) : null
  }
  const typicalFrame = (position: Position) => {
    const knee = across([position], 'knee')!
    const distance = (pick: (typeof picks)[Position][number]) => Math.abs(pick.angles.knee! - knee)
    return picks[position].reduce((a, b) => (distance(b) < distance(a) ? b : a)).frame
  }
  const everywhere: Position[] = ['bottom', 'front', 'top']
  return {
    side,
    strokes: strokes.length,
    cadence: 60 / median(strokes.map((s) => s.end - s.start)),
    angles: {
      knee: across(['bottom'], 'knee'),
      torso: across(everywhere, 'torso'),
      elbow: across(everywhere, 'elbow'),
      hipTop: across(['top'], 'hip'),
      hipBottom: across(['bottom'], 'hip'),
    },
    cameraLow: filmedFromBelow(frames, side),
    stills: { bottom: typicalFrame('bottom'), front: typicalFrame('front'), top: typicalFrame('top') },
  }
}
