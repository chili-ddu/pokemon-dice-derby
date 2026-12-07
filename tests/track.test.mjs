import test from 'node:test'
import assert from 'node:assert/strict'
import { screenPoint, stripeRadius, H } from '../src/stadium/geometry.ts'
import { sharedDistance } from '../src/stadium/progress.ts'
import { metresAt, SPRINT_STEP, FINISH } from '../src/game/rules.ts'

test('all nine staggered lanes meet the same finish line', () => {
  const starts = new Set()
  for (let i = 0; i < 9; i++) {
    starts.add(screenPoint(i, 0).x)
    const { x, y } = screenPoint(i, 200)
    assert.ok(Math.abs(x - H) < 1e-8)
    assert.ok(Math.abs(y - stripeRadius(i)) < 1e-8)
  }
  assert.equal(starts.size, 9)
})
test('camera travel respects both checkpoints and never wins early', () => {
  for (const turn of [10, 45, 110]) {
    assert.equal(sharedDistance(SPRINT_STEP, turn, turn) + metresAt(SPRINT_STEP), 140)
    assert.equal(sharedDistance(FINISH, turn, turn) + metresAt(FINISH), 200)
    assert.ok(sharedDistance(14, turn, 8) + metresAt(14) < 200)
  }
})
