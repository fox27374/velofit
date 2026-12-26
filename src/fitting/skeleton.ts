import { joints, type Point, type Side } from './measure'

/** Draws the measured joints of the near side over a still. */
export function drawSkeleton(context: CanvasRenderingContext2D, points: Point[], side: Side) {
  const j = joints(side)
  const line = [j.wrist, j.elbow, j.shoulder, j.hip, j.knee, j.ankle]
    .map((index) => points[index])
    .filter((p) => p.visibility >= 0.5)
  const size = Math.max(context.canvas.width, context.canvas.height) / 250
  context.lineJoin = 'round'
  // White below blue, so the line shows on dark kit and on a bright wall.
  for (const [colour, width] of [
    ['#fff', 2.2 * size],
    ['#1b45cc', size],
  ] as const) {
    context.strokeStyle = colour
    context.fillStyle = colour
    context.lineWidth = width
    context.beginPath()
    for (const p of line) context.lineTo(p.x, p.y)
    context.stroke()
    for (const p of line) {
      context.beginPath()
      context.arc(p.x, p.y, size + width / 2, 0, 2 * Math.PI)
      context.fill()
    }
  }
}
