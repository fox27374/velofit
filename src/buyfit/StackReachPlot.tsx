import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { LegProportion } from './sizing'
import type { BikeSize, StackReachWindow } from './matcher'

/**
 * Candidate bikes on the stack/reach plane. The plotted area is the search
 * window itself, so nothing marks a "best" spot inside it.
 *
 * The plot earns its place by showing what the list cannot: which bikes are
 * effectively the same shape, and which one sits off on its own. It carries no
 * more authority than the window does — the window is `No source`, and the
 * drawing is only a picture of it.
 */

// The drawing is laid out in CSS pixels at the width of its container, so it
// can fill the section while text and points keep their size.
const DEFAULT_W = 520
const heightFor = (w: number) => Math.round(Math.min(Math.max(w * 0.6, 300), 520))
const PAD = { top: 26, right: 12, bottom: 42, left: 42 }
// Keeps dots at the edge of the window off the frame.
const INSET = 18

const DOT_R = 7
const GROUP_R = 11
const TAP_R = 18

export function legHint(p: LegProportion | null | undefined): string | null {
  if (p === 'long')
    return 'Long legs: bikes towards the upper left of the chart (more stack, less reach) may suit you better.'
  if (p === 'short')
    return 'Short legs: bikes towards the lower right of the chart (less stack, more reach) may suit you better.'
  return null
}

/** Round values inside [min, max], in the smallest step that gives at most `most` of them. */
export function ticks(min: number, max: number, most: number): number[] {
  const step = [5, 10, 20, 50, 100].find((s) => (max - min) / s <= most) ?? 200
  const out: number[] = []
  for (let v = Math.ceil(min / step) * step; v <= max; v += step) out.push(v)
  return out
}

export interface Dot<T> {
  x: number
  y: number
  r: number
  items: T[]
}

/** Merges dots that would overlap into one at their average position, closest pair first. */
export function mergeDots<T>(points: { x: number; y: number; item: T }[]): Dot<T>[] {
  const dots: Dot<T>[] = points.map(({ x, y, item }) => ({ x, y, r: DOT_R, items: [item] }))
  for (;;) {
    let closest: [number, number] | null = null
    let gap = 0
    for (let i = 0; i < dots.length; i++) {
      for (let j = i + 1; j < dots.length; j++) {
        const d = Math.hypot(dots[i].x - dots[j].x, dots[i].y - dots[j].y) - dots[i].r - dots[j].r
        if (d < gap) {
          gap = d
          closest = [i, j]
        }
      }
    }
    if (!closest) return dots
    const [a, b] = [dots[closest[0]], dots[closest[1]]]
    const items = [...a.items, ...b.items]
    const mean = (p: number, q: number) => (p * a.items.length + q * b.items.length) / items.length
    dots.splice(closest[1], 1)
    dots[closest[0]] = { x: mean(a.x, b.x), y: mean(a.y, b.y), r: GROUP_R, items }
  }
}

const keyOf = (b: BikeSize) => `${b.bikeId}-${b.size}`

export function StackReachPlot({
  bikes,
  brand,
  fitWindow,
  median,
  names,
}: {
  bikes: BikeSize[]
  /** The brand to show; the others turn grey. Null shows every brand. */
  brand: string | null
  fitWindow: StackReachWindow
  median: number | null
  names: Map<string, string>
}) {
  const box = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(DEFAULT_W)
  // One bike of the opened dot, so the choice survives dots merging differently on resize.
  const [opened, setOpened] = useState<string | null>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => el.clientWidth > 0 && setW(Math.round(el.clientWidth))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [bikes.length === 0])

  if (bikes.length === 0) return null
  const H = heightFor(W)
  const right = W - PAD.right
  const bottom = H - PAD.bottom

  const nameOf = (b: BikeSize) => names.get(b.bikeId) ?? `${b.brand} ${b.family}`

  // A window of one bike has no width or height; the 1 keeps the scale finite.
  const reachSpan = Math.max(fitWindow.reachMax - fitWindow.reachMin, 1)
  const stackSpan = Math.max(fitWindow.stackMax - fitWindow.stackMin, 1)
  const pxPerReach = (right - PAD.left - 2 * INSET) / reachSpan
  const pxPerStack = (bottom - PAD.top - 2 * INSET) / stackSpan
  const px = (reach: number) => PAD.left + INSET + (reach - fitWindow.reachMin) * pxPerReach
  // Stack grows upwards, as it does on the bike.
  const py = (stack: number) => bottom - INSET - (stack - fitWindow.stackMin) * pxPerStack
  // The frame's edges in mm, inset included.
  const x0 = fitWindow.reachMin - INSET / pxPerReach
  const x1 = fitWindow.reachMin + reachSpan + INSET / pxPerReach
  const y0 = fitWindow.stackMin - INSET / pxPerStack
  const y1 = fitWindow.stackMin + stackSpan + INSET / pxPerStack

  const shown = bikes.filter((b) => brand === null || b.brand === brand)
  const others = bikes.filter((b) => brand !== null && b.brand !== brand)
  const dots = mergeDots(shown.map((b) => ({ x: px(b.reach), y: py(b.stack), item: b })))
  const open = dots.find((d) => d.items.some((b) => keyOf(b) === opened))

  const toggle = (dot: Dot<BikeSize>) => setOpened(dot === open ? null : keyOf(dot.items[0]))

  // A constant ratio is the line stack = median × reach, cut off at the frame.
  const lineX0 = median === null ? 0 : Math.max(x0, y0 / median)
  const lineX1 = median === null ? 0 : Math.min(x1, y1 / median)

  return (
    <div class="plot-box" ref={box}>
      <svg
        class="plot"
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        role="group"
        aria-label={`Stack and reach of ${shown.length} bikes that fit your window`}
      >
        {ticks(x0, x1, Math.floor(W / 70)).map((v) => (
          <g key={`reach-${v}`}>
            <line class="plot-grid" x1={px(v)} y1={PAD.top} x2={px(v)} y2={bottom} />
            <text class="plot-label" x={px(v)} y={bottom + 16} text-anchor="middle">
              {v}
            </text>
          </g>
        ))}
        {ticks(y0, y1, Math.floor(H / 50)).map((v) => (
          <g key={`stack-${v}`}>
            <line class="plot-grid" x1={PAD.left} y1={py(v)} x2={right} y2={py(v)} />
            <text class="plot-label" x={PAD.left - 6} y={py(v) + 4} text-anchor="end">
              {v}
            </text>
          </g>
        ))}
        <rect
          class="plot-frame"
          x={PAD.left}
          y={PAD.top}
          width={right - PAD.left}
          height={bottom - PAD.top}
        />
        <text class="plot-label" x={4} y={14}>
          stack mm
        </text>
        <text class="plot-label" x={PAD.left} y={H - 6}>
          reach mm
        </text>
        {/* Outside the frame: the corner bikes sit where these words would go. */}
        {median !== null && (
          <>
            <text class="plot-side" x={76} y={14}>
              ↖ more upright
            </text>
            <text class="plot-side" x={right} y={H - 6} text-anchor="end">
              racier ↘
            </text>
          </>
        )}

        {median !== null && lineX0 < lineX1 && (
          <line
            class="plot-median"
            x1={px(lineX0)}
            y1={py(median * lineX0)}
            x2={px(lineX1)}
            y2={py(median * lineX1)}
          />
        )}

        {others.map((b) => (
          <circle key={keyOf(b)} class="plot-other" cx={px(b.reach)} cy={py(b.stack)} r="4" />
        ))}

        {/* Below every dot, so a tap on a dot never opens its neighbour. */}
        {dots.map((dot) => (
          <circle
            key={`tap-${keyOf(dot.items[0])}`}
            class="plot-tap"
            cx={dot.x}
            cy={dot.y}
            r={TAP_R}
            onClick={() => toggle(dot)}
          />
        ))}

        {dots.map((dot) => {
          const label = dot.items
            .map((b) => `${nameOf(b)}, size ${b.size}: stack ${b.stack} mm, reach ${b.reach} mm`)
            .join('\n')
          return (
            <g
              key={keyOf(dot.items[0])}
              class="plot-dot"
              role="button"
              tabindex={0}
              aria-label={label}
              aria-pressed={dot === open}
              onClick={() => toggle(dot)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return
                e.preventDefault()
                toggle(dot)
              }}
            >
              <title>{label}</title>
              <circle class="plot-point" cx={dot.x} cy={dot.y} r={dot.r} />
              {dot.items.length > 1 && (
                <text class="plot-count" x={dot.x} y={dot.y + 4} text-anchor="middle">
                  {dot.items.length}
                </text>
              )}
            </g>
          )
        })}
      </svg>

      <div class="plot-card" aria-live="polite">
        {open ? (
          <ul>
            {open.items.map((b) => (
              <li key={keyOf(b)}>
                <strong>{nameOf(b)}</strong> size {b.size}
                <span>
                  stack {b.stack} · reach {b.reach} mm
                </span>
              </li>
            ))}
          </ul>
        ) : (
          shown.length > 0 && 'Tap a dot to see its bikes. A number means several bikes in one spot.'
        )}
      </div>
    </div>
  )
}
