import test from 'node:test'
import assert from 'node:assert/strict'
import { createGameplayReporter } from '../src/analytics/gameplay.js'
import { vipCatalog } from '../src/data/trainers.js'
import { BettingMatch } from '../src/game/betting.js'

const seats = [{ name: 'First player' }, { name: 'Second player' }, { bot: 'steady' }]
function setup() {
  const table = new BettingMatch(seats.length)
  table.players[2].bot = seats[2].bot
  const room = { gameId: 'private-game-id', playing: true, seats, game: { table } }
  const events = []
  const ledger = new Map()
  const reporter = () =>
    createGameplayReporter(
      (name, params) => events.push([name, params]),
      () => ({ getItem: (key) => ledger.get(key), setItem: (key, value) => ledger.set(key, value) }),
    )
  return { table, room, events, reporter }
}

test('report approved human bets at settlement using their original timing and effective odds', () => {
  const { table, room, events, reporter } = setup()
  const report = reporter()
  report(room, 0)
  assert.equal(events.length, 0)

  table.start(1000)
  report(room, 0)
  table.players[0].cards.push(vipCatalog.findIndex((card) => card.effect === 'late'))
  assert.equal(table.place(0, 0, 'r0-0', 0, 2100), true)
  assert.equal(table.place(0, 0, 'r1-0', 0, 2300), false)
  table.position([10, 10, 9, 2, 1, 0, 0, 0, 0], 3)
  assert.equal(table.place(0, 4, 'r1-0', 14, 18_000), true)
  table.position([10, 10, 10, 2, 1, 0, 0, 0, 0], 5)
  assert.equal(table.place(0, 1, 'c0', 15, 19_000), true)
  assert.equal(table.place(1, 0, 'r3-0', 15, 19_100), false)
  report(room, 0)
  assert.deepEqual(events, [['match_start', {}]])

  table.position([15, 10, 10, 2, 1, 0, 0, 0, 0], 3)
  const checkpoint = JSON.parse(JSON.stringify(room))
  report(checkpoint, 0)
  const bets = events.filter(([name]) => name === 'bet_settled').map(([, params]) => params)
  assert.deepEqual(bets.map((bet) => bet.bet_timing), ['opening', 'near_cutoff', 'after_cutoff'])
  assert.deepEqual(bets.map((bet) => bet.rolls_elapsed), [0, 14, 15])
  assert.deepEqual(bets.map((bet) => bet.bet_elapsed_ms), [1100, 17000, 18000])
  assert.deepEqual(bets.map((bet) => bet.third_racer_step), [0, 9, 10])
  assert.equal(bets[0].payout_multiplier, table.slots.get('r0-0').mult)
  assert.equal(bets[0].points_at_risk, table.slots.get('r0-0').loss)
  assert.equal(bets[0].bet_result, 'hit')
  assert.equal(bets[1].bet_result, 'miss')
  assert.deepEqual(events.at(-1), [
    'round_complete',
    { round_number: 1, bet_count: 3, chip_concentration_pct: 50 },
  ])
  assert.equal(JSON.stringify(events).includes('private-game-id'), false)
  report(checkpoint, 0)
  reporter()(checkpoint, 0)
  assert.equal(events.length, 5)
})

test('recovery reports only the seated human and backfills unsent settled rounds once', () => {
  const { table, room, events, reporter } = setup()
  const report = reporter()
  table.bettingOpenedAt = 1000
  table.roundLog = Array.from({ length: 4 }, () => ({
    betAnalytics: [[{ category: 'rank', chips: 2, multiplier: 3, loss: 2, won: true }], [], null],
  }))
  report(room, -1)
  report(room, 2)
  assert.deepEqual(events, [])

  report(room, 1)
  assert.deepEqual(events, [
    ['match_start', {}],
    ...[1, 2, 3, 4].map((round) => ['round_complete', { round_number: round, bet_count: 0 }]),
    ['match_complete', {}],
  ])
  reporter()(room, 1)
  assert.equal(events.length, 6)
})
