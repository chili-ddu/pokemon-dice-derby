import { LAP_METRES, RACE_METRES } from '../game/rules.ts'

const PI = Math.PI,
  IN = 36.5,
  R = IN + 0.3,
  H = (LAP_METRES - 2 * PI * R) / 4,
  LANE_METRES = 1.22
const STRAIGHT_START = RACE_METRES - 2 * H,
  FRONT_METRES = STRAIGHT_START / 3
const GAP = 2.8,
  OUT = IN + 9 * GAP
// Wider artwork only. Staggers use the measured track.
const laneRadius = (i: number) => IN + i * LANE_METRES + (i === 0 ? 0.3 : 0.2)
const stripeRadius = (i: number) => IN + (i + 0.5) * GAP

function point(i: number, metres: number) {
  const r = laneRadius(i),
    lap = 4 * H + 2 * PI * r
  // The finish is at the tangent where the home straight meets bend one.
  let d = lap - RACE_METRES + metres
  if (d < PI * r) {
    const a = d / r
    return { x: H + r * Math.sin(a), y: r * Math.cos(a), a }
  }
  d -= PI * r
  if (d < 2 * H) return { x: H - d, y: -r, a: PI }
  d -= 2 * H
  if (d < PI * r) {
    const a = PI + d / r
    return { x: -H + r * Math.sin(a), y: r * Math.cos(a), a }
  }
  return { x: -H + d - PI * r, y: r, a: 2 * PI }
}
// Move the drawn centre out along the lane normal without changing progress or start angle.
function screenPoint(i: number, metres: number) {
  const { x, y, a } = point(i, metres),
    offset = stripeRadius(i) - laneRadius(i)
  return { x: x + Math.sin(a) * offset, y: y + Math.cos(a) * offset, a }
}

function ring(c: CanvasRenderingContext2D, r: number) {
  c.beginPath()
  c.arc(H, 0, r, PI / 2, -PI / 2, true)
  c.arc(-H, 0, r, -PI / 2, PI / 2, true)
  c.closePath()
}

export { FRONT_METRES, GAP, H, IN, OUT, PI, STRAIGHT_START, ring, screenPoint, stripeRadius }
