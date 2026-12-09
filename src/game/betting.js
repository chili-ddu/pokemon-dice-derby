import { FINISH, laneForSum, outcome, pastBetLine } from './rules.ts'
import { entrants, laneColors, laneName, teams } from '../data/entrants.js'
import { matchups, rankRows } from '../data/odds.js'
import { vipCatalog } from '../data/trainers.js'
import { exoticRules } from './markets.js'

const betRanks = ['1위', '2위 이내', '3위 이내']
function deckOf(items) {
  const deck = items.slice()
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  return deck
}
const ids = (arr) => arr.map((_, i) => i)
function buildSpots(props, exotics) {
  const spots = []
  function add(id, tab, title, mult, loss, details) {
    spots.push({ id, tab, title, mult, loss, ...details })
  }
  entrants.forEach(([label], lane) => {
    rankRows[Math.min(lane, 8 - lane)].forEach(([mult, loss], slot) => {
      const limit = slot < 3 ? 1 : slot < 5 ? 2 : 3
      add('r' + lane + '-' + slot, 'rank', laneName(label) + ' ' + betRanks[limit - 1], mult, loss, {
        lane,
        limit,
      })
    })
  })
  for (const [i, color] of Object.keys(teams).entries()) {
    const team = teams[color]
    const title = color === '검정' ? '따라큐 5위 이하' : team.name + ' 팀 우승'
    add('c' + i, 'color', title, team.odds, color === '검정' ? 0 : 1, { color })
  }
  for (const index of props) {
    const [left, right, mult, loss] = matchups[index]
    const label = (n) => laneName(entrants[n - 3][0])
    const opponent =
      right.length === 1 ? label(right[0]) : teams[laneColors[right[0] - 3]].name + ' 팀 전원'
    add('p' + index, 'prop', label(left) + '이 ' + opponent + '보다 앞섬', mult, loss, {
      left: left - 3,
      right: right.map((n) => n - 3),
    })
  }
  for (const index of exotics) {
    const [title, mult, loss] = exoticRules[index]
    for (let i = 0; i < 3; i++)
      add('e' + index + '-' + i, 'exotic', title, mult, loss, { exotic: index, seat: i + 1 })
  }
  return spots
}
function isWin(spot, result) {
  switch (spot.tab) {
    case 'rank':
      return result.ranks[spot.lane] <= spot.limit
    case 'color':
      return spot.color === '검정' ? result.ranks[4] >= 5 : laneColors[result.winner] === spot.color
    case 'prop':
      return spot.right.every((r) => result.steps[spot.left] > result.steps[r])
    case 'exotic':
      return exoticRules[spot.exotic][3](result.steps, result.order)
  }
}
class BettingMatch {
  constructor(count) {
    this.round = 0
    this.winsByLane = Array(entrants.length).fill(0)
    this.players = Array.from({ length: count }, (_, id) => ({ id, money: 0, cards: [] }))
    this.propDeck = deckOf(ids(matchups))
    this.exoticDeck = deckOf(ids(exoticRules))
    this.vipDeck = deckOf(ids(vipCatalog))
    this.discard = []
    this.exotics = []
    this.prepare()
  }
  prepare() {
    // Apply a win only after that race's podium and VIP selection are done.
    if (this.result) this.winsByLane[this.result.winner]++
    this.stageUntil = 0
    this.pendingVip = []
    this.result = null
    this.rollStats = entrants.map(() => ({ hits: 0, bonuses: 0 }))
    this.round++
    this.phase = 'ready'
    this.bettingOpenedAt = null
    this.closed = false
    this.exotics.push(this.exoticDeck.pop())
    this.spots = buildSpots(this.propDeck.splice(0, 5), this.exotics)
    this.slots = new Map(this.spots.map((s) => [s.id, s]))
    this.bets = []
    this.scores = null
    this.deals = null
    this.steps = Array(9).fill(0)
    for (const p of this.players) {
      p.lastBetTurn = -1
      p.accrued = 0
      p.rollChips = 0
      p.usedPig = []
      const values = this.players.length >= 7 ? [2, 3, 4, 5] : [2, 3, 3, 4, 5]
      p.tokens = values.map((value) => ({ value }))
      for (const id of this.effects(p, 'extra')) {
        const card = vipCatalog[id]
        p.tokens.push({ value: card.value, bonus: true, fee: card.fee })
      }
    }
  }
  effects(p, type) {
    return p.cards.filter((id) => vipCatalog[id].effect === type)
  }
  canStart() {
    return this.phase === 'ready'
  }
  start(now = Date.now()) {
    if (this.canStart()) {
      this.phase = 'running'
      this.bettingOpenedAt = now
    }
    return this.phase === 'running'
  }
  position(steps, sum, bonus = false) {
    if (this.phase !== 'running') return
    const lane = laneForSum(sum)
    // Older mid-race saves have no reliable roll history.
    if (this.rollStats) {
      this.rollStats[lane].hits++
      if (bonus) this.rollStats[lane].bonuses++
    }
    this.steps = steps.slice()
    for (const p of this.players) {
      if (sum === 2 || sum === 12) {
        const chips = this.effects(p, 'dice').length
        p.money += chips
        p.rollChips += chips
      }
      p.accrued += this.effects(p, 'fav').filter((id) => vipCatalog[id].lane === lane).length
    }
    this.closed = pastBetLine(steps) >= 3
    if (steps.includes(FINISH)) this.settle()
  }
  eligible(p) {
    return !!p && this.phase === 'running' && (!this.closed || this.effects(p, 'late').length > 0)
  }
  occupants(spot) {
    return this.bets.filter((b) => b.spot === spot.id)
  }
  canPlace(player, token, spot) {
    const p = this.players[player],
      t = p?.tokens[token]
    if (
      !spot ||
      !p ||
      !t ||
      !this.eligible(p) ||
      this.bets.some((b) => b.player === player && b.token === token)
    )
      return false
    if (
      spot.tab === 'exotic' &&
      this.bets.some((b) => b.player === player && this.slots.get(b.spot).exotic === spot.exotic)
    )
      return false
    const occupants = this.occupants(spot)
    if (!occupants.length) return true
    return (
      occupants.length === 1 &&
      occupants[0].player !== player &&
      this.effects(p, 'pig').some((id) => vipCatalog[id].value === t.value && !p.usedPig.includes(id))
    )
  }
  // Resolve shared cards against the latest occupied holes.
  betTarget(player, index, spot) {
    if (!spot) return null
    if (spot.tab !== 'exotic') return this.canPlace(player, index, spot) ? spot : null
    let shared = null
    for (const slot of this.spots) {
      if (slot.exotic !== spot.exotic || !this.canPlace(player, index, slot)) continue
      if (!this.occupants(slot).length) return slot
      shared ??= slot
    }
    return shared
  }
  place(player, token, id, rolls, now = Date.now()) {
    const spot = this.slots.get(id)
    if (!this.canPlace(player, token, spot)) return false
    const p = this.players[player]
    if (this.occupants(spot).length) {
      p.usedPig.push(
        this.effects(p, 'pig').find(
          (c) => !p.usedPig.includes(c) && vipCatalog[c].value === p.tokens[token].value,
        ),
      )
    }
    const bet = { player, token, spot: id }
    if (!p.bot && Number.isInteger(rolls)) {
      bet.timing = {
        elapsedMs: this.bettingOpenedAt == null ? null : Math.max(0, now - this.bettingOpenedAt),
        rolls,
        thirdRacerStep: this.steps.slice().sort((a, b) => b - a)[2],
        afterCutoff: this.closed,
      }
    }
    this.bets.push(bet)
    return true
  }
  betPoints(p, s, t) {
    const risk = this.effects(p, 'risk').length
    const premium =
      s.tab === 'rank' && s.limit === 1
        ? teams[laneColors[s.lane]].bonus * this.effects(p, 'high').length
        : 0
    const mult = s.mult + premium,
      bonus = 2 * risk
    const loss = (t.bonus && t.value === 2 ? 0 : s.loss) + (t.fee || 0) + risk
    return { mult, bonus, gain: t.value * mult + bonus, loss }
  }
  settle() {
    if (this.phase !== 'running') return
    this.phase = 'settled'
    this.closed = true
    const result = outcome(this.steps)
    this.result = result
    const betAnalytics =
      this.bettingOpenedAt == null ? null : this.players.map((p) => (p.bot ? null : []))
    this.scores = this.players.map((p) => {
      let wins = 0,
        losses = 0,
        cardChips = result.winner === 4 ? 0 : p.accrued
      const lines = []
      for (const b of this.bets.filter((b) => b.player === p.id)) {
        const s = this.slots.get(b.spot),
          t = p.tokens[b.token],
          won = isWin(s, result)
        const { mult, gain, loss } = this.betPoints(p, s, t)
        const amount = won ? gain : -loss
        if (won) wins += amount
        else losses -= amount
        lines.push({ title: s.title, value: t.value, won, amount })
        betAnalytics?.[p.id]?.push({
          category: s.tab,
          chips: t.value,
          multiplier: mult,
          loss,
          won,
          timing: b.timing,
        })
      }
      for (const id of this.effects(p, 'side')) {
        for (const lane of vipCatalog[id].pair) {
          const amounts = sideReward(lane)
          cardChips += amounts[result.ranks[lane] - 1] || 0
        }
      }
      const before = p.money
      p.money = Math.max(0, before + wins + cardChips - losses)
      return {
        lines,
        wins,
        losses,
        cardChips: cardChips + p.rollChips,
        change: p.money - before + p.rollChips,
        total: p.money,
      }
    })
    logRace(this, betAnalytics)
  }
  deal() {
    if (this.phase !== 'settled' || this.round === 4) return false
    this.phase = 'draft'
    const draw = () => {
      if (!this.vipDeck.length) this.vipDeck = deckOf(this.discard.splice(0))
      return this.vipDeck.pop()
    }
    this.deals = this.players.map(() => [draw(), draw()])
    return true
  }
  selectVip(player, id, now = Date.now()) {
    if (
      this.phase !== 'draft' ||
      !this.stageUntil ||
      now >= this.stageUntil ||
      !this.deals[player]?.includes(id)
    )
      return false
    this.pendingVip ??= []
    this.pendingVip[player] = id
    return true
  }
  awardVip(player, id) {
    const offer = this.deals?.[player]
    if (this.phase !== 'draft' || !offer?.includes(id)) return false
    const p = this.players[player]
    p.cards.push(id)
    if (vipCatalog[id].effect === 'gift') p.money += [9, 6, 4][p.cards.length - 1]
    this.discard.push(...offer.filter((c) => c !== id))
    this.deals[player] = null
    return true
  }
}
function sideReward(lane) {
  return laneColors[lane] === '주황' ? [10, 8, 3] : [6, 4, 2]
}
// Full records stay local. A chip click requests just the online totals,
// separate from the room snapshots and the game timer.
function logRace(table, betAnalytics) {
  table.roundLog ??= []
  const [_, art, name] = entrants[table.result.winner][2].findLast(
    ([n]) => n <= table.winsByLane[table.result.winner],
  )
  table.roundLog[table.round - 1] = {
    art,
    name,
    at: Date.now(),
    results: table.scores.map((s) => ({
      total: s.total,
      bets: s.lines.length,
      hits: s.lines.filter((line) => line.won).length,
    })),
    ...(betAnalytics && { betAnalytics }),
  }
}

export { BettingMatch, buildSpots, isWin, sideReward }
