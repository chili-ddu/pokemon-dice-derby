import { BettingMatch, buildSpots } from './betting.js'
import { gameState } from './state.js'
import { reset } from './race.js'
import { raceClock, raceState } from './raceState.js'
import { DicePhysics } from '../vendor/dice-physics.js'
import { drawDice } from '../dice/tray.js'
import { orient } from '../dice/outcome.js'
import { trackLeaders } from '../stadium/camera.js'
import { setView } from '../stadium/intro.js'
import { progress } from '../stadium/progress.ts'
import { drawPositions } from '../stadium/renderer.js'
import { highlightRoll, lanes, paint, renderRollCounts } from '../stadium/runners.js'
import { cameraState, motion } from '../stadium/state.js'
import { paintBets, renderSpots } from '../ui/board.js'
import { spotList } from '../ui/elements.js'

// Rebuild presentation from the latest confirmed turn, never replay missed bets or rolls.
export function restoreGame(s, viewer, now) {
  const m = Object.assign(Object.create(BettingMatch.prototype), s.table)
  m.spots = buildSpots(s.props, m.exotics)
  m.slots = new Map(m.spots.map((spot) => [spot.id, spot]))
  gameState.match = m
  gameState.viewer = viewer
  reset()
  Object.assign(raceState, { rolls: s.rolls, previous: s.previous, streak: s.streak, finished: !!m.result })
  raceClock.preparing = !s.rolls
  raceClock.rollStarted = s.rolls ? -1 : 0
  motion.runMs = Math.max(0, now - s.firstAt)
  motion.cruiseMs = s.cruiseMs
  progress.visualTurn = s.rolls
  progress.sprintTurn = s.sprintTurn
  for (const l of lanes) {
    l.visibleSteps = l.steps = m.steps[l.index]
    paint(l)
    l.token.classList.toggle('active', s.previous === l.index)
  }
  renderRollCounts()
  if (s.rolls) {
    drawDice(
      DicePhysics.initial().map((p, i) => orient([p], s.dice[i])),
      0,
    )
    highlightRoll(s.previous)
  }
  renderSpots()
  paintBets()
  spotList.scrollTop = 0
  setView(false)
  trackLeaders(lanes.map((l) => l.visibleSteps))
  cameraState.pan = null
  drawPositions()
}
