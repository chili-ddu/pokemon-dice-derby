import { FINISH, SHARED_METRES, SPRINT_STEP, SPRINT_SHARED } from '../game/rules.ts'

// Distance is presentation only. All bets, ties and victories use the integer steps.
const progress: { visualTurn: number; sprintTurn: number | null } = { visualTurn: 0, sprintTurn: null }
function sharedDistance(lead: number, turn: number, entered = progress.sprintTurn) {
  if (lead >= FINISH) return SHARED_METRES
  if (lead < SPRINT_STEP) {
    const p = lead / SPRINT_STEP
    return SPRINT_SHARED * (1 - (1 - p * p) * Math.exp(-turn / 32))
  }
  // Save a time-based share of the final 28 m for turns won by trailing
  // runners. At 14 steps, 60% of that cruising pace still remains.
  const elapsed = entered === null ? 0 : Math.max(0, turn - entered)
  const timeLeft = elapsed <= 28 ? 1 - elapsed / 40 : 0.3 * Math.exp(-(elapsed - 28) / 12)
  const toGo = FINISH - lead
  const share = Math.min(0.6 * toGo, 1 - (0.4 * (lead - SPRINT_STEP)) / (FINISH - 1 - SPRINT_STEP))
  return SHARED_METRES - (SHARED_METRES - SPRINT_SHARED) * timeLeft * share
}

export { progress, sharedDistance }
