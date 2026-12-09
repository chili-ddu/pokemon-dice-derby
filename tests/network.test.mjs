import test from 'node:test'
import assert from 'node:assert/strict'
import { createPatchBuilder, applyPatch } from '../src/network/patch.ts'

const fresh = () => ({
  revision: 1,
  playing: true,
  gameId: 'A',
  game: {
    table: { round: 1, steps: [0, 0], stageUntil: 0 },
    dice: [1, 1],
  },
})

test('in-place edits synchronize, gaps request full state, new round resets base', () => {
  const buildPatch = createPatchBuilder()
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
  assert.equal(createPatchBuilder()(room), null)
})

test('separate rooms keep independent patch histories and send absolute deadlines', () => {
  const a = createPatchBuilder(),
    b = createPatchBuilder()
  const first = fresh(),
    second = fresh()
  second.gameId = 'B'
  a(first)
  b(second)
  const base = structuredClone(first)
  first.game.table.stageUntil = 10000
  first.game.dice = [5, 2]
  first.revision++
  assert.deepEqual(applyPatch(base, JSON.parse(a(first))), first)
  second.revision++
  assert.equal(JSON.parse(b(second)).base, 1)
  first.revision++
  assert.equal(JSON.parse(a(first)).table.stageUntil, 10000)
})
