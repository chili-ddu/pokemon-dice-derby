const FINISH = 15,
  TURN_MS = 650
// Display metres and camera timing never affect the integer race result.
const LAP_METRES = 400,
  RACE_METRES = 200,
  SHARED_METRES = 120,
  DICE_METRES = RACE_METRES - SHARED_METRES
const SPRINT_STEP = 9,
  SPRINT_METRES = 140,
  LOCK_STEP = FINISH - 3,
  MAX_DRIFT = 2
// Multiply before dividing so that the 9- and 15-step checkpoints are exact.
const metresAt = (steps: number) => (steps * DICE_METRES) / FINISH
const SPRINT_SHARED = SPRINT_METRES - metresAt(SPRINT_STEP)
const distanceLabel = (steps: number) => Math.round(metresAt(steps)) + 'm'
const atFinishRemaining = (steps: number) => distanceLabel(FINISH - steps)
// This clock only drives the broadcast. Match distance and bets use integer steps.
// Keep a fixed pace on the straight until betting closes.
export const RESULT_MS = 10000,
  CHOICE_MS = 20000,
  FINAL_MS = 20000,
  PHOTO_MS = 680,
  HOLD_MS = 1000
const timing = { opening: 10000, curve: 1200, straight: 2500, closed: 1600, winningMove: 2500 }
const pastBetLine = (steps: readonly number[]) => steps.filter((step) => step >= 10).length
const laneForSum = (sum: number) => Math.max(0, Math.min(8, sum - 3))
const moveSize = (streak: number, bonus: number) => 1 + (streak % 2 === 0 ? bonus : 0)
const advance = (steps: number, streak: number, bonus: number) =>
  Math.min(FINISH, steps + moveSize(streak, bonus))
// Tied racers share a rank. Count only racers strictly ahead.
function outcome(steps: readonly number[]) {
  const ranks = steps.map((p) => 1 + steps.filter((v) => v > p).length)
  return { steps, ranks, order: steps.slice().sort((a, b) => b - a), winner: ranks.indexOf(1) }
}

export {
  FINISH,
  LAP_METRES,
  LOCK_STEP,
  MAX_DRIFT,
  RACE_METRES,
  SHARED_METRES,
  SPRINT_METRES,
  SPRINT_SHARED,
  SPRINT_STEP,
  TURN_MS,
  advance,
  atFinishRemaining,
  distanceLabel,
  laneForSum,
  metresAt,
  outcome,
  pastBetLine,
  timing,
}
