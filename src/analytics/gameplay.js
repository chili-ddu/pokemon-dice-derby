const storageKey = 'pokemon-dice-derby:analytics:sent-matches'
const retainedMatches = 24
const started = 1
const completed = 2
const roundBit = (index) => 1 << (index + 2)
const categories = new Set(['rank', 'color', 'prop', 'exotic'])

function timingGroup({ rolls, thirdRacerStep, afterCutoff }) {
  if (afterCutoff) return 'after_cutoff'
  if (rolls === 0) return 'opening'
  if (thirdRacerStep < 4) return 'early'
  if (thirdRacerStep < 8) return 'middle'
  return 'near_cutoff'
}

function betParameters(round, bet) {
  const { category, chips, multiplier, loss, won, timing } = bet
  if (!categories.has(category) || ![chips, multiplier, loss].every(Number.isFinite)) return null

  const params = {
    round_number: round,
    bet_category: category,
    chip_value: chips,
    payout_multiplier: multiplier,
    points_at_risk: loss,
    bet_result: won ? 'hit' : 'miss',
  }
  if (timing && Number.isInteger(timing.rolls) && Number.isInteger(timing.thirdRacerStep)) {
    params.bet_timing = timingGroup(timing)
    params.rolls_elapsed = timing.rolls
    params.third_racer_step = timing.thirdRacerStep
    if (Number.isFinite(timing.elapsedMs)) params.bet_elapsed_ms = timing.elapsedMs
  }
  return params
}

function savedMatches(getStorage) {
  try {
    return new Map(JSON.parse(getStorage().getItem(storageKey)) ?? [])
  } catch {
    return new Map()
  }
}

function createGameplayReporter(send, getStorage) {
  let lastGame = ''
  let lastFlags = 0
  return function report(room, seat) {
    const table = room?.game?.table
    const player = room?.seats?.[seat]
    if (!room?.playing || !room.gameId || !player || player.bot || !table) return
    const rounds = Array.isArray(table.roundLog) ? table.roundLog : []
    const roundBets = rounds.slice(0, 4).map((round) => round?.betAnalytics?.[seat])
    if (table.bettingOpenedAt == null && !roundBets.some(Array.isArray)) return

    const matchEnded = Array.isArray(roundBets[3])
    const pending = roundBets.reduce(
      (flags, bets, i) => (Array.isArray(bets) ? flags | roundBit(i) : flags),
      matchEnded ? started | completed : started,
    )
    const inMemory = room.gameId === lastGame ? lastFlags : 0
    if ((inMemory & pending) === pending) return

    // Refresh the ledger before dispatching so a reconnect in a different tab can reuse it.
    const sent = savedMatches(getStorage)
    let flags = inMemory | (sent.get(room.gameId) ?? 0)
    const previous = flags
    const events = []
    if (!(flags & started)) {
      events.push(['match_start', {}])
      flags |= started
    }
    for (let i = 0; i < roundBets.length; i++) {
      const bit = roundBit(i)
      const bets = roundBets[i]
      if (!Array.isArray(bets) || (flags & bit)) continue
      const roundNumber = i + 1
      let totalChips = 0
      let largestBet = 0
      let betCount = 0
      for (const bet of bets) {
        const params = bet && betParameters(roundNumber, bet)
        if (!params) continue
        events.push(['bet_settled', params])
        betCount++
        totalChips += params.chip_value
        largestBet = Math.max(largestBet, params.chip_value)
      }
      const summary = { round_number: roundNumber, bet_count: betCount }
      if (totalChips > 0) summary.chip_concentration_pct = Math.round(100 * largestBet / totalChips)
      events.push(['round_complete', summary])
      flags |= bit
    }
    if (!(flags & completed) && matchEnded) {
      events.push(['match_complete', {}])
      flags |= completed
    }
    lastGame = room.gameId
    lastFlags = flags
    if (flags === previous) return

    sent.set(room.gameId, flags)
    while (sent.size > retainedMatches) sent.delete(sent.keys().next().value)
    try {
      getStorage().setItem(storageKey, JSON.stringify([...sent]))
    } catch {
      // Storage restrictions leave deduplication available in this tab until reload.
    }
    for (const [name, params] of events) {
      try {
        send(name, params)
      } catch {
        // Analytics may be blocked and should never interrupt a match.
      }
    }
  }
}

const enqueue = createGameplayReporter(
  (name, params) => window.gtag('event', name, params),
  () => window.localStorage,
)

function reportGameplay(room, seat) {
  if (
    import.meta.env.PROD &&
    location.origin === 'https://chili-ddu.github.io' &&
    typeof window.gtag === 'function'
  ) {
    enqueue(room, seat)
  }
}

export { createGameplayReporter, reportGameplay }
