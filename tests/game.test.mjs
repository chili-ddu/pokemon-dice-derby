import test from 'node:test'
import assert from 'node:assert/strict'
import { BettingMatch, isWin } from '../src/game/betting.js'
import { advance, laneForSum, outcome, timing, distanceLabel, FINISH } from '../src/game/rules.ts'
import { vipCatalog } from '../src/data/trainers.js'
import { entrants, teams } from '../src/data/entrants.js'

const effect = (key, value) =>
  vipCatalog.findIndex((c) => c.effect === key && (value === undefined || c.value === value))

test('paired outer lanes, streak bonus every other roll and finish cap', () => {
  assert.deepEqual(
    Array.from({ length: 11 }, (_, i) => laneForSum(i + 2)),
    [0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 8],
  )
  assert.deepEqual(
    entrants.map(([, team]) => advance(0, 2, teams[team].bonus)),
    [4, 4, 3, 2, 1, 2, 3, 4, 4],
  )
  assert.deepEqual(
    [1, 2, 3, 4].map((n) => advance(0, n, 3)),
    [1, 4, 1, 4],
  )
  assert.equal(advance(14, 2, 3), FINISH)
  assert.equal(distanceLabel(3), '16m')
  assert.deepEqual(timing, { opening: 10000, curve: 1200, straight: 2500, closed: 1600, winningMove: 2500 })
})

test('shared places, strict duels and Team Rocket distance boundaries', () => {
  const result = outcome([15, 12, 12, 10, 9, 7, 5, 4, 2])
  assert.deepEqual(result.ranks, [1, 2, 2, 4, 5, 6, 7, 8, 9])
  assert.equal(isWin({ tab: 'prop', left: 1, right: [2] }, result), false)
  assert.equal(isWin({ tab: 'color', color: '검정' }, result), true)
  assert.equal(isWin({ tab: 'exotic', exotic: 2 }, result), true)
  assert.equal(isWin({ tab: 'exotic', exotic: 2 }, outcome([15, 12, 11])), false)
  assert.equal(isWin({ tab: 'exotic', exotic: 3 }, outcome([15, 14, 13])), true)
  assert.equal(isWin({ tab: 'exotic', exotic: 3 }, outcome([15, 13, 12])), false)
})

test('occupied spots, chip reuse and one overlap per trainer', () => {
  const m = new BettingMatch(3)
  assert.equal(m.place(0, 0, 'r0-0'), false)
  m.start()
  assert.ok(m.place(0, 0, 'r0-0'))
  assert.equal(m.place(0, 0, 'r0-1'), false)
  assert.equal(m.place(1, 0, 'r0-0'), false)
  m.players[1].cards.push(effect('pig', 2))
  assert.equal(m.place(1, 1, 'r0-0'), false)
  assert.ok(m.place(1, 0, 'r0-0'))
  m.players[2].cards.push(effect('pig', 2))
  assert.equal(m.place(2, 0, 'r0-0'), false)
  const id = m.exotics[0]
  assert.ok(m.place(0, 1, 'e' + id + '-0'))
  assert.equal(m.place(0, 2, 'e' + id + '-1'), false)
  assert.ok(m.place(2, 1, 'e' + id + '-1'))
})

test('third racer closes betting at step ten, late trainer lasts until finish', () => {
  const m = new BettingMatch(2)
  m.players[1].cards.push(effect('late'))
  m.start()
  m.position([10, 10, 9, 3, 2, 1, 1, 0, 0], 4)
  assert.equal(m.closed, false)
  m.position([10, 10, 10, 3, 2, 1, 1, 0, 0], 5)
  assert.equal(m.closed, true)
  assert.equal(m.place(0, 0, 'r0-0'), false)
  assert.ok(m.place(1, 0, 'r0-0'))
  m.position([15, 10, 10, 3, 2, 1, 1, 0, 0], 3)
  assert.equal(m.place(1, 1, 'r0-1'), false)
  assert.equal(m.scores[1].total, 14)
})

test('losses never take the balance below zero, settling twice has no effect', () => {
  const m = new BettingMatch(2)
  m.start()
  m.players[0].money = 1
  m.place(0, 0, 'r0-0')
  m.position([1, 15, 7, 5, 1, 0, 0, 0, 0], 4)
  assert.equal(m.scores[0].losses, 2)
  assert.equal(m.scores[0].change, -1)
  assert.equal(m.players[0].money, 0)
  m.settle()
  assert.equal(m.roundLog.length, 1)
})
for (const count of [2, 6, 7, 8])
  test(count + ' players complete four races, draft three times and retain evolutions', () => {
    const m = new BettingMatch(count)
    assert.equal(vipCatalog.length, 32)
    assert.deepEqual(
      m.players[0].tokens.map((t) => t.value),
      count >= 7 ? [2, 3, 4, 5] : [2, 3, 3, 4, 5],
    )
    for (let round = 1; round <= 4; round++) {
      assert.equal(m.round, round)
      assert.equal(m.winsByLane[1], round - 1)
      assert.equal(m.exotics.length, round)
      assert.ok(m.start())
      assert.ok(m.place(0, 0, 'r1-0'))
      m.position([10, 15, 9, 3, 2, 1, 1, 0, 0], 4)
      assert.equal(m.phase, 'settled')
      assert.equal(m.roundLog.length, round)
      assert.equal(m.roundLog.at(-1).name, ['꼬부기', '어니부기', '거북왕', '거북왕'][round - 1])
      assert.equal(m.deal(), round < 4)
      if (round === 4) break
      m.stageUntil = Date.now() + 20000
      m.deals.forEach(([a, b], i) => {
        assert.ok(m.selectVip(i, a))
        assert.ok(m.selectVip(i, b))
        assert.equal(m.pendingVip[i], b)
        assert.ok(m.awardVip(i, b))
        assert.equal(m.players[i].cards.length, round)
      })
      m.prepare()
    }
  })
