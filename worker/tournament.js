import { BettingMatch, buildSpots } from '../src/game/betting.js'
import { botDraft, runBotBets } from '../src/game/bots.js'
import { stadiumBots } from '../src/data/bots.js'
import { laneColors, teams } from '../src/data/entrants.js'
import {
  advance,
  laneForSum,
  timing,
  TURN_MS,
  SPRINT_STEP,
  metresAt,
  pastBetLine,
  RESULT_MS,
  CHOICE_MS,
  FINAL_MS,
  PHOTO_MS,
  HOLD_MS,
} from '../src/game/rules.ts'
import { STRAIGHT_START } from '../src/stadium/geometry.ts'
import { sharedDistance } from '../src/stadium/progress.ts'

function die() {
  const data = new Uint8Array(1)
  do crypto.getRandomValues(data)
  while (data[0] >= 252)
  return 1 + (data[0] % 6)
}
function interval(m, turn) {
  if (m.closed) return timing.closed
  const lead = Math.max(...m.steps)
  return lead >= SPRINT_STEP || sharedDistance(lead, turn, null) + metresAt(lead) >= STRAIGHT_START
    ? timing.straight
    : timing.curve
}
function begin(m, now) {
  m.start(now)
  const props = m.spots.filter((s) => s.tab === 'prop').map((s) => Number(s.id.slice(1)))
  const firstAt = now + timing.opening
  return {
    m,
    props,
    firstAt,
    nextAt: firstAt,
    botAt: m.players.some((p) => p.bot?.turns[0] === 0) ? now + 3000 : null,
    rolls: 0,
    previous: -1,
    streak: 0,
    dice: [1, 1],
    rolledAt: 0,
    cruiseMs: timing.curve,
    castMs: 0,
    sprintTurn: null,
  }
}
export function startGame(room, now) {
  const m = new BettingMatch(room.seats.length)
  room.seats.forEach((p, i) => {
    if (p.bot) m.players[i].bot = stadiumBots.find((b) => b.type === p.bot)
  })
  return begin(m, now)
}
// Save the private decks but rebuild the derived betting grid on wake.
export function checkpoint(game) {
  if (!game) return null
  const { spots, slots, ...m } = game.m
  return { ...game, m }
}
export function revive(game) {
  const m = Object.assign(Object.create(BettingMatch.prototype), game.m)
  m.spots = buildSpots(game.props, m.exotics)
  m.slots = new Map(m.spots.map((s) => [s.id, s]))
  game.m = m
  return game
}
export function view(game, seat = -1) {
  if (!game) return null
  const { m, botAt, nextAt, ...race } = game
  const { spots, slots, propDeck, vipDeck, exoticDeck, discard, deals, pendingVip, ...table } = m
  table.deals = deals?.map((offer, i) => (i === seat ? offer : null)) ?? null
  table.pendingVip = table.players.map((_, i) => (i === seat ? (pendingVip[i] ?? null) : null))
  return { ...race, table }
}
export function gameAction(room, game, id, d, now) {
  const i = room.seats.findIndex((p) => p.id === id && !p.bot && p.online)
  const m = game.m
  if (i < 0 || d.game !== room.gameId || d.round !== m.round) return false
  if (d.kind === 'vip' && Number.isInteger(d.card)) return m.selectVip(i, d.card, now)
  if (d.kind !== 'bet' || !Number.isInteger(d.token) || typeof d.spot !== 'string') return false
  const spot = m.betTarget(i, d.token, m.slots.get(d.spot))
  return !!spot && m.place(i, d.token, spot.id, game.rolls, now)
}
export const dueAt = (g) => Math.min(g.nextAt, g.botAt ?? Infinity)

// One authoritative commit per cast. No animation frames or browser clocks enter the rules.
export function advanceGame(room, g, now, roll = die) {
  const m = g.m
  if (now < dueAt(g)) return g
  if (m.phase === 'settled') {
    if (m.round === 4) {
      room.playing = false
      room.gameId = ''
      room.seats = room.seats.filter((p) => p.online)
      room.seats.forEach((p) => (p.ready = !!p.bot))
      return null
    }
    m.deal()
    m.stageUntil = g.nextAt = now + CHOICE_MS
    botDraft(m, now)
    return g
  }
  if (m.phase === 'draft') {
    m.deals.forEach((offer, i) => {
      const pick = m.pendingVip[i]
      m.awardVip(i, offer.includes(pick) ? pick : offer[Math.floor(Math.random() * offer.length)])
    })
    m.prepare()
    return begin(m, now)
  }
  if (g.botAt != null && now >= g.botAt) {
    const seconds = (now - g.firstAt + timing.opening) / 1000
    runBotBets(m, g, seconds)
    g.botAt = !g.rolls && seconds < 7 ? g.firstAt - 3000 : null
    if (now < g.nextAt) return g
  }
  const budget = pastBetLine(m.steps) >= 2 ? timing.closed : g.cruiseMs
  g.castMs = Math.min(1080, budget - TURN_MS - 150)
  g.rolledAt = now
  g.dice = [roll(), roll()]
  const sum = g.dice[0] + g.dice[1],
    lane = laneForSum(sum)
  g.streak = g.previous === lane ? g.streak + 1 : 1
  g.previous = lane
  g.rolls++
  const steps = m.steps.slice(),
    start = steps[lane],
    bonus = teams[laneColors[lane]].bonus
  steps[lane] = advance(start, g.streak, bonus)
  m.position(steps, sum, g.streak % 2 === 0 && bonus > 0)
  if (g.sprintTurn === null && steps[lane] >= SPRINT_STEP) g.sprintTurn = g.rolls
  g.cruiseMs = interval(m, g.rolls)
  if (m.phase === 'settled') {
    const crossing = Math.max(
      1550,
      Math.min(2350, timing.winningMove - g.castMs + 180 * (steps[lane] - start - 1)),
    )
    m.stageUntil = g.nextAt =
      now + g.castMs + crossing + PHOTO_MS + HOLD_MS + (m.round === 4 ? FINAL_MS : RESULT_MS)
    g.botAt = null
  } else {
    g.nextAt = now + g.cruiseMs
    if (
      m.players.some(
        (p) => p.bot && m.eligible(p) && m.bets.filter((b) => b.player === p.id).length < p.tokens.length,
      )
    )
      g.botAt = Math.min(g.nextAt - 30, now + g.castMs + TURN_MS)
  }
  return g
}
