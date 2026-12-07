import { FINISH, advance, laneForSum, outcome, pastBetLine } from './rules.ts'
import { laneColors } from '../data/entrants.js'
import { vipCatalog } from '../data/trainers.js'
import { isWin } from './betting.js'
import { raceState } from './raceState.js'
import { ownsClock } from './rounds.js'
import { saveGame } from './snapshot.js'
import { gameState } from './state.js'
import { lanes } from '../stadium/runners.js'
import { paintBets } from '../ui/board.js'

function estimateBoard() {
  // Independent local sequence keeps the game's RNG and actual roll untouched.
  let seed = gameState.match.steps.reduce(
    (a, v) => Math.imul(a ^ v, 16777619) >>> 0,
    893123 + gameState.match.round * 97 + raceState.rolls,
  )
  const die = () =>
    1 + Math.floor((((seed = Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296) * 6)
  const trials = 256,
    states = []
  for (let j = 0; j < trials; j++) {
    const s = gameState.match.steps.slice()
    let prev = raceState.previous,
      run = raceState.streak
    for (;;) {
      const i = laneForSum(die() + die())
      run = i === prev ? run + 1 : 1
      prev = i
      s[i] = advance(s[i], run, lanes[i].bonus)
      if (s[i] === FINISH) break
    }
    states.push(outcome(s))
  }
  const chances = new Map()
  return (spot) => {
    const key =
      spot.tab === 'rank'
        ? 'r' + spot.lane + '-' + spot.limit
        : spot.tab === 'exotic'
          ? 'e' + spot.exotic
          : spot.id
    if (!chances.has(key)) chances.set(key, states.filter((s) => isWin(spot, s)).length / trials)
    return chances.get(key)
  }
}
function botDecision(p, chance) {
  const bot = p.bot,
    own = gameState.match.bets.filter((b) => b.player === p.id)
  const used = own.map((b) => gameState.match.slots.get(b.spot))
  const free = p.tokens.map((t, i) => ({ ...t, i })).filter((t) => !own.some((b) => b.token === t.i))
  const lead = Math.max(...gameState.match.steps)
  // Count distinct opponents per runner, including different rank targets.
  const fans = new Map()
  if (bot.type === 'crowd')
    for (const bet of gameState.match.bets) {
      const spot = gameState.match.slots.get(bet.spot)
      if (bet.player === p.id || spot.tab !== 'rank') continue
      if (!fans.has(spot.lane)) fans.set(spot.lane, new Set())
      fans.get(spot.lane).add(bet.player)
    }
  const savingBig = bot.type === 'reserve' && lead < 9 && raceState.rolls < 28
  const smallest = savingBig ? Math.min(...free.map((t) => t.value)) : 0
  let best = null
  for (const s of gameState.match.spots) {
    const rank = s.tab === 'rank',
      prob = chance(s)
    if (prob === 0) continue
    const diff = rank ? lead - gameState.match.steps[s.lane] : 0
    let preference = 0
    switch (bot.type) {
      case 'balanced':
        preference = prob * 3 - s.loss * 0.35 + (used.some((b) => b.tab === s.tab) ? 0 : 2)
        break
      case 'safe':
        preference = prob * 5 - s.loss * 0.8 + (rank && s.limit === 3 ? 3 : 0)
        break
      case 'long':
        preference = (rank && s.limit === 1 ? 4 : 0) + s.mult * 0.55 - (prob < 0.05 ? 5 : 0)
        break
      case 'form':
        preference =
          rank && diff <= 1
            ? 5 - diff + (raceState.previous === s.lane && raceState.streak % 2 === 1 ? 1 : 0)
            : 0
        break
      case 'team':
        preference = s.tab === 'color' ? 6 : rank && diff < 2 ? 1 : 0
        break
      case 'duel':
        preference = s.tab === 'prop' ? 6 + prob * 2 : 0
        break
      case 'finish':
        preference = s.tab === 'exotic' ? 5 : 0
        break
      case 'combo':
        if (rank && s.lane === raceState.previous && raceState.streak % 2 === 1 && lanes[s.lane].bonus)
          preference = 5 + lanes[s.lane].bonus
        break
      case 'spread':
        if (rank)
          preference = used.some((b) => b.lane === s.lane)
            ? -6
            : used.some((b) => b.tab === 'rank' && laneColors[b.lane] === laneColors[s.lane])
              ? 1
              : 6
        break
      case 'crowd':
        preference = rank ? Math.min(3, fans.get(s.lane)?.size || 0) * 4 : 0
        break
      case 'reserve':
        preference = savingBig ? -s.loss : prob * 4
        break
      case 'chaser':
        if (rank && diff >= 1 && diff <= 3 && prob >= 0.1) preference = 8 + (s.limit === 2 ? 3 : 0)
        break
    }
    if (rank && used.some((b) => b.lane === s.lane)) preference -= 3
    for (const token of free) {
      if (savingBig && token.value !== smallest) continue
      if (!gameState.match.canPlace(p.id, token.i, s)) continue
      const { gain, loss } = gameState.match.betPoints(p, s, token)
      const expected = prob * gain - (1 - prob) * loss
      const reserve = prob < 0.45 && bot.type !== 'long' && free.length > 1 ? 0.85 * token.value : 0
      const score = preference + expected * 0.72 - reserve
      if (!best || score > best.score) best = { s, token, score }
    }
  }
  return best
}
// Each bot can place at most one bet per throw, even across host changes.
function runBotBets(openingSeconds = 0) {
  if (!ownsClock() || gameState.match.phase !== 'running' || !gameState.match.players.some((p) => p.bot))
    return
  let chance = null,
    changed = false
  const lead = Math.max(...gameState.match.steps),
    crossed = pastBetLine(gameState.match.steps)
  for (const p of gameState.match.players) {
    if (!p.bot || !gameState.match.eligible(p)) continue
    const own = gameState.match.bets.filter((b) => b.player === p.id).length
    if (own >= p.tokens.length) continue
    const target = p.bot.turns[own] ?? 40 + 2 * (own - 4)
    if (!raceState.rolls) {
      if (own || target !== 0 || openingSeconds < (p.bot.type === 'team' ? 3 : 7)) continue
    } else if (raceState.rolls < target && crossed < 2 && lead < 12) continue
    if (p.lastBetTurn === raceState.rolls) continue
    chance ??= estimateBoard()
    const choice = botDecision(p, chance)
    if (!choice) continue
    const { s, token } = choice
    if (!gameState.match.place(p.id, token.i, s.id)) continue
    p.lastBetTurn = raceState.rolls
    changed = true
  }
  if (changed) {
    paintBets()
    saveGame()
  }
}
function botDraft() {
  if (!ownsClock()) return
  for (const p of gameState.match.players) {
    const offered = gameState.match.deals[p.id]
    if (!p.bot || !offered || gameState.match.pendingVip?.[p.id] != null) continue
    const value = (id) => {
      const c = vipCatalog[id],
        index = p.bot.vip.indexOf(c.effect)
      return (index === -1 ? 0 : 10 - index * 2) + (c.value || 0) + (c.effect === 'gift' ? 3 : 0)
    }
    gameState.match.selectVip(p.id, value(offered[1]) > value(offered[0]) ? offered[1] : offered[0])
  }
}

export { botDraft, runBotBets }
