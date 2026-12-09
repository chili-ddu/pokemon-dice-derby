import { DicePhysics } from '../vendor/dice-physics.js'

// A cube has the same collision shape after a quarter turn. Blend the correction
// during lift-off, then leave the simulated bounces and resting pose untouched.
const normals = [null, [0, 0, 1], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, -1]]
export function orient(path, value) {
  const end = path.at(-1)
  const top = DicePhysics.topFace(end).value
  if (top === value) return path
  const [x, y, z] = normals[value],
    [a, b, c] = normals[top]
  const identity = end.q.clone().set(0, 0, 0, 1)
  const turn = identity.clone()
  if (top + value === 7) turn.set(x ? 0 : 1, x ? 1 : 0, 0, 0)
  else turn.set(y * c - z * b, z * a - x * c, x * b - y * a, 1).normalize()
  const lift = path.length === 1 ? 0 : Math.max(1, Math.min(10, Math.floor(path.length / 5)))
  return path.map((p, i) => ({ ...p, q: p.q.mult(i < lift ? identity.slerp(turn, i / lift) : turn) }))
}
