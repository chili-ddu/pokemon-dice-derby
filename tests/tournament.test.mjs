import test from 'node:test'
import assert from 'node:assert/strict'
import { newRoom, arrive, lobbyAction } from '../worker/lobby.js'
import {
  startGame,
  gameAction,
  advanceGame,
  dueAt,
  view,
  checkpoint,
  revive,
} from '../worker/tournament.js'
import { DicePhysics } from '../src/vendor/dice-physics.js'
import { orient } from '../src/dice/outcome.js'
import { timing, CHOICE_MS, FINAL_MS } from '../src/game/rules.ts'

const host = 'aa',
  guest = 'bb'
function lobby() {
  const room = newRoom(host)
  arrive(room, host, 'H')
  arrive(room, guest, 'G')
  return room
}
test('only a host can fill vacant unlocked seats with distinct bots and run as spectator', () => {
  const room = lobby()
  const add = (chair) => ({ kind: 'add-bot', chair })
  assert.equal(lobbyAction(room, guest, add(0)), false)
  assert.equal(lobbyAction(room, host, { kind: 'toggle-chair', chair: 0 }), true)
  assert.equal(lobbyAction(room, host, add(0)), false)
  assert.equal(lobbyAction(room, host, add(-1)), false)
  assert.equal(lobbyAction(room, host, add(1)), true)
  assert.equal(lobbyAction(room, host, add(1)), false)
  assert.equal(lobbyAction(room, host, { kind: 'start' }), false)
  assert.equal(lobbyAction(room, host, { kind: 'toggle-chair', chair: 0 }), true)
  for (const i of [0, 2, 3, 4, 5, 6, 7]) assert.ok(lobbyAction(room, host, add(i)))
  assert.equal(new Set(room.seats.map((p) => p.bot)).size, 8)
  assert.equal(lobbyAction(room, guest, { kind: 'choose-chair' }), false)
  assert.equal(lobbyAction(room, guest, { kind: 'start' }), false)
  assert.equal(lobbyAction(room, host, { kind: 'start' }), true)
  const game = startGame(room, 1000)
  assert.equal(game.m.players.filter((p) => p.bot).length, 8)
  assert.equal(
    gameAction(room, game, host, { kind: 'bet', round: 1, game: room.gameId, spot: 'c0', token: 0 }, 1001),
    false,
  )
  assert.equal(lobbyAction(room, host, { kind: 'remove-bot', target: room.seats[0].id }), false)
})
test('server arbitrates occupied cards, expired game ids, reused tokens and non-player actions', () => {
  const room = lobby()
  for (const id of [host, guest]) lobbyAction(room, id, { kind: 'choose-chair' })
  assert.equal(lobbyAction(room, host, { kind: 'start' }), false)
  lobbyAction(room, guest, { kind: 'ready', ready: true })
  assert.ok(lobbyAction(room, host, { kind: 'start' }))
  const game = startGame(room, 0)
  const bet = { kind: 'bet', round: 1, game: room.gameId, spot: 'r1-0', token: 0 }
  assert.equal(gameAction(room, game, guest, { ...bet, game: 'expired' }, 1), false)
  assert.equal(gameAction(room, game, guest, { ...bet, round: 2 }, 1), false)
  assert.ok(gameAction(room, game, guest, { ...bet, player: 0 }, 1))
  assert.equal(gameAction(room, game, host, bet, 2), false)
  assert.equal(gameAction(room, game, guest, { ...bet, spot: 'c0' }, 3), false)
  assert.deepEqual(game.m.bets, [
    {
      player: 1, token: 0, spot: 'r1-0',
      timing: { elapsedMs: 1, rolls: 0, thirdRacerStep: 0, afterCutoff: false },
    },
  ])
})
test('a four-race game survives a checkpoint at every event, hides offers and returns to lobby', () => {
  const room = lobby()
  lobbyAction(room, host, { kind: 'choose-chair' })
  lobbyAction(room, guest, { kind: 'choose-chair' })
  lobbyAction(room, guest, { kind: 'ready', ready: true })
  for (let chair = 2; chair < 8; chair++) lobbyAction(room, host, { kind: 'add-bot', chair })
  assert.ok(lobbyAction(room, host, { kind: 'start' }))
  let now = 100000,
    g = startGame(room, now)
  const step = () => {
    now = dueAt(g)
    g = revive(JSON.parse(JSON.stringify(checkpoint(g))))
    g = advanceGame(room, g, now, () => 1)
  }
  for (let round = 1; round <= 4; round++) {
    assert.equal(g.m.round, round)
    assert.equal(g.firstAt - now, timing.opening)
    assert.equal(g.m.winsByLane[0], round - 1)
    assert.equal(g.m.players[0].cards.length, round - 1)
    assert.equal(g.m.bets.length, 0)
    while (g.m.phase === 'running') {
      step()
      assert.ok(g.rolls <= 6)
    }
    assert.equal(g.rolls, 6)
    assert.ok(g.m.bets.some((b) => b.player >= 2))
    assert.equal(g.m.roundLog.length, round)
    assert.equal(g.m.result.winner, 0)
    assert.equal(g.m.steps[0], 15)
    assert.equal(g.m.phase, 'settled')
    if (round === 4) {
      assert.ok(g.nextAt - now >= FINAL_MS)
      step()
      break
    }
    step()
    assert.equal(g.m.phase, 'draft')
    assert.equal(g.nextAt - now, CHOICE_MS)
    const own = view(g, 0).table
    assert.equal(own.deals[1], null)
    assert.equal(own.vipDeck, undefined)
    assert.ok(view(g).table.deals.every((v) => v === null))
    const choose = (card, t) =>
      gameAction(room, g, host, { kind: 'vip', round, game: room.gameId, card }, t)
    const [first, last] = own.deals[0]
    assert.ok(choose(first, now))
    assert.ok(choose(last, g.nextAt - 1))
    assert.equal(choose(first, g.nextAt), false)
    assert.equal(view(g, 1).table.pendingVip[0], null)
    assert.ok(g.m.players.slice(2).every((p) => g.m.deals[p.id].includes(g.m.pendingVip[p.id])))
    step()
    assert.equal(g.m.players[0].cards.at(-1), last)
    assert.equal(g.m.players[1].cards.length, round)
  }
  assert.equal(g, null)
  assert.equal(room.playing, false)
  assert.ok(room.seats.every((p) => p.ready === !!p.bot))
})
test('all 36 face corrections preserve launch orientation and land on the server value', () => {
  const [initial] = DicePhysics.initial()
  for (let from = 1; from <= 6; from++) {
    const [pose] = orient([initial], from)
    for (let to = 1; to <= 6; to++) {
      const path = orient(Array(20).fill(pose), to)
      assert.equal(DicePhysics.topFace(path[0]).value, from)
      assert.equal(DicePhysics.topFace(path.at(-1)).value, to)
    }
  }
})

test('server clock uses the curve, straight and closed intervals and rejects late bets', () => {
  const room = lobby()
  lobbyAction(room, host, { kind: 'choose-chair' })
  lobbyAction(room, host, { kind: 'add-bot', chair: 1 })
  lobbyAction(room, host, { kind: 'start' })
  const g = startGame(room, 0)
  const cast = () => advanceGame(room, g, g.nextAt, () => 1)
  advanceGame(room, g, 9999, () => 1)
  assert.equal(g.rolls, 0)
  cast()
  assert.equal(g.rolledAt, 10000)
  assert.equal(g.nextAt - g.rolledAt, timing.curve)
  g.m.steps[1] = 10
  cast()
  assert.equal(g.nextAt - g.rolledAt, timing.straight)
  assert.equal(g.m.closed, false)
  g.m.steps[2] = 10
  g.m.steps[0] = 9
  cast()
  assert.equal(g.m.closed, true)
  assert.equal(g.nextAt - g.rolledAt, timing.closed)
  const bet = { kind: 'bet', game: room.gameId, round: 1, spot: 'c1', token: 0 }
  assert.equal(gameAction(room, g, host, bet, g.rolledAt + 1), false)
})
