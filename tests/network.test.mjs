import test from 'node:test'
import assert from 'node:assert/strict'
import { buildPatch, applyPatch, resetPatches } from '../src/network/patch.ts'

const pose = (x) => ({ x, y: 0, z: 1, q: { x: 0, y: 0, z: 0, w: 1 } })
const fresh = () => ({
  revision: 1,
  playing: true,
  gameId: 'A',
  game: {
    table: { round: 1, steps: [0, 0], stageUntil: 0 },
    dice: [pose(0.1234567), pose(2)],
    throwing: null,
  },
})

test('in-place edits synchronize, gaps request full state, new round resets base', () => {
  resetPatches()
  const room = fresh()
  const base = structuredClone(room)
  assert.equal(buildPatch(room), null)
  room.game.table.steps[1]++
  room.revision++
  const patch = JSON.parse(buildPatch(room))
  assert.deepEqual(applyPatch(base, patch), room)
  assert.equal(applyPatch(room, patch), null)
  assert.equal(applyPatch(base, { ...patch, roster: { revision: 7 } }), null)
  room.game.table.round++
  assert.equal(buildPatch(room), null)
  room.gameId = 'B'
  assert.equal(buildPatch(room), null)
  resetPatches()
  assert.equal(buildPatch(room), null)
})

test('dice keep exact landing faces and changing deadlines across patches', () => {
  resetPatches()
  const room = fresh()
  let copy = structuredClone(room)
  buildPatch(room)
  room.game.throwing = {
    paths: room.game.dice.map((d) => [pose(1.1234567), d]),
    duration: 500,
    shakeMs: 200,
    motion: [],
    elapsed: 10,
  }
  room.game.table.stageUntil = 5000
  room.revision++
  copy = applyPatch(copy, JSON.parse(buildPatch(room)))
  assert.equal(copy.game.throwing.paths[0][0].x, 1.1235)
  assert.deepEqual(
    copy.game.throwing.paths.map((p) => p.at(-1)),
    room.game.dice,
  )
  room.revision++
  room.game.throwing.elapsed = 190
  const patch = JSON.parse(buildPatch(room))
  assert.equal('cast' in patch, false)
  assert.equal(patch.table.stageUntil, 5000)
  copy = applyPatch(copy, patch)
  assert.equal(copy.game.throwing.elapsed, 190)
  room.revision++
  room.game.throwing = null
  assert.deepEqual(applyPatch(copy, JSON.parse(buildPatch(room))), room)
})
