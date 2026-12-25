import type { Evidence } from '../buyfit/InfoPanel'
import type { Discipline } from '../buyfit/sizing'
import type { AngleKey } from './measure'

/** Order is the order to work in: the saddle first, because moving it moves everything else. */
export const ANGLES: { key: AngleKey; label: string; how: string }[] = [
  {
    key: 'knee',
    label: 'Knee bend, pedal at the bottom',
    how: 'How far the knee is from a straight leg (0° is straight).',
  },
  {
    key: 'torso',
    label: 'Back angle',
    how: 'Hip to shoulder against the horizontal (0° is flat, 90° is upright).',
  },
  {
    key: 'hipTop',
    label: 'Hip angle, pedal at the top',
    how: 'Shoulder, hip, knee. The tightest the hip gets.',
  },
  {
    key: 'elbow',
    label: 'Elbow angle',
    how: 'Shoulder, elbow, wrist (180° is a straight arm).',
  },
  {
    key: 'hipBottom',
    label: 'Hip angle, pedal at the bottom',
    how: 'Shoulder, hip, knee. The widest the hip gets.',
  },
]

export type Target = {
  /** Degrees, both ends included; null when the angle is shown but not scored. */
  range: [number, number] | null
  evidence: Evidence
  source: string
}

/** Approved ranges. The reasoning is in doc/fit-targets-research.md. */
export const TARGETS: Record<Discipline, Record<AngleKey, Target>> = {
  road: {
    knee: {
      range: [30, 40],
      evidence: 'Sourced',
      source: 'Ferrer-Roca et al. 2012, measured on video while pedaling. Retul and Velogic agree.',
    },
    torso: { range: [40, 50], evidence: 'Sourced', source: 'Velogic (40-50°) and BikeFittr (35-50°).' },
    elbow: {
      range: [150, 170],
      evidence: 'Sourced',
      source: 'Velogic (155-170°) and BikeFittr (150-170°), hands on the hoods.',
    },
    hipTop: {
      range: [44, 58],
      evidence: 'Weak',
      source: 'One fitter, John Weirath: 44-50° for flexible riders, 52-58° for recreational ones.',
    },
    hipBottom: { range: null, evidence: 'Weak', source: 'One source only (Velogic, 90-105°), so not scored.' },
  },
  triathlon: {
    knee: {
      range: [30, 42],
      evidence: 'Weak',
      source: 'Sources disagree: BikeFittr says straighter than road, Weirath more bent, Velogic the same.',
    },
    torso: {
      range: [12, 25],
      evidence: 'Sourced',
      source: 'Velogic, BikeFittr and Fintelman et al. 2014. Elite riders sit lower than age-groupers.',
    },
    elbow: { range: [90, 110], evidence: 'Weak', source: 'One source, BikeFittr. Forearms on the pads.' },
    hipTop: { range: null, evidence: 'No source', source: 'No established target for this angle, so not scored.' },
    hipBottom: { range: null, evidence: 'Weak', source: 'One source only (Velogic, 85-105°), so not scored.' },
  },
}

export type Verdict = 'in range' | 'slightly low' | 'slightly high' | 'too low' | 'too high'

/** Judges the whole degree the rider reads, so 40° never counts as above 40. */
export function verdict(value: number, [min, max]: [number, number]): Verdict {
  const shown = Math.round(value)
  if (shown < min) return min - shown <= 5 ? 'slightly low' : 'too low'
  if (shown > max) return shown - max <= 5 ? 'slightly high' : 'too high'
  return 'in range'
}

type Advice = { low: string; high: string }

const ROAD_ADVICE: Partial<Record<AngleKey, Advice>> = {
  knee: {
    low: 'Your leg is very straight at the bottom, so the saddle is probably too high. Lower it a little.',
    high: 'Your knee stays bent at the bottom, so the saddle is probably too low. Raise it a little.',
  },
  torso: {
    low: 'You are bent far down, so the bars are probably too low or too far away. Raise them or bring them closer.',
    high: 'You sit quite upright, so the bars are probably high or close. If that is comfortable, leave it; if you want to sit lower, lower them or move them away.',
  },
  hipTop: {
    low: 'Your hip is squeezed at the top, so the bars are probably too low. Raise them a little.',
    high: 'Your hip stays wide open at the top, so the bars are probably high. If that is comfortable, leave it; if you want to sit lower, lower them.',
  },
  elbow: {
    low: 'Your elbows are bent a lot, so the bars are probably too close. Move them away a little.',
    high: 'Your arms are almost straight. Try relaxing your elbows first; if they still end up straight, the bars are probably too far away.',
  },
}

const ADVICE: Record<Discipline, Partial<Record<AngleKey, Advice>>> = {
  road: ROAD_ADVICE,
  triathlon: {
    knee: ROAD_ADVICE.knee,
    torso: {
      low: 'Your back is very flat, so the armrests are probably low. If you cannot hold this position, raise them.',
      high: 'You sit high for a tri position, so the armrests are probably high. Lower them a little if you can still breathe and see ahead comfortably.',
    },
    elbow: {
      low: 'Your elbows are bent tightly, so the armrests are probably too close. Move them forward a little.',
      high: 'Your arms are stretched out, so the armrests are probably too far forward. Bring them back a little.',
    },
  },
}

/** What to change first, and which angles to look at again after that. */
export function nextStep(angles: Record<AngleKey, number | null>, discipline: Discipline) {
  const off = ANGLES.flatMap(({ key, label }) => {
    const { range } = TARGETS[discipline][key]
    const value = angles[key]
    const advice = ADVICE[discipline][key]
    if (!range || value === null || !advice) return []
    const result = verdict(value, range)
    if (result === 'in range') return []
    return [{ key, label, text: result.endsWith('low') ? advice.low : advice.high }]
  })
  return { first: off[0] ?? null, later: off.slice(1) }
}
