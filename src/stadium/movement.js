import { FINISH, TURN_MS, timing } from '../game/rules.ts'
import { clearEffects, playEffect, stopRaceAudio } from '../audio/sound.js'
import { nextInterval, throwLimit } from '../game/race.js'
import { raceClock, raceState } from '../game/raceState.js'
import { gameState } from '../game/state.js'
import { showCrossing, trackLeaders } from './camera.js'
import { stopWaiting } from './intro.js'
import { progress } from './progress.ts'
import { aimFront, drawPositions, resetFront } from './renderer.js'
import { lanes } from './runners.js'
import { cameraState, motion } from './state.js'
import { packMetres, reduce } from './track.js'
import { board } from '../ui/elements.js'
import { trayMoving } from '../ui/layout.js'

function resetRunning() {
  clearTimeout(motion.finishTimer)
  stopWaiting()
  resetFront()
  cancelAnimationFrame(cameraState.motionFrame)
  clearTimeout(motion.botTimer)
  cameraState.motionFrame = 0
  motion.chase = null
  motion.runSince = null
  motion.runMs = 0
  progress.visualTurn = 0
  motion.cruiseMs = timing.curve
  for (const l of lanes) {
    l.frame = 0
    l.extraFrames = 0
  }
}
function runClock(now) {
  if (motion.runSince === null) return
  const dt = Math.max(0, now - motion.runSince)
  motion.runSince += dt
  motion.runMs += dt
  progress.visualTurn += dt / motion.cruiseMs
}
function stopRunning() {
  runClock(performance.now())
  motion.runSince = null
  cancelAnimationFrame(cameraState.motionFrame)
  cameraState.motionFrame = 0
}
function startRunning() {
  stopWaiting()
  if (motion.runSince !== null || reduce.matches) return
  motion.runSince = performance.now()
  cameraState.motionFrame = requestAnimationFrame(runTick)
}
// Run at a steady pace from one revealed result to the next. Once the next
// throw starts, synchronize the remaining distance with its actual landing time.
function pursuit(t) {
  return t
}
function syncThrow(duration) {
  if (!motion.chase) return
  advancePack(performance.now())
  if (!motion.chase) return
  if (!duration) {
    finishMotion(motion.chase.lane)
    return
  }
  const { lane, phase, boost } = motion.chase
  motion.chase.start = lane.visibleSteps
  motion.chase.at = motion.runMs
  motion.chase.duration = duration
  motion.chase.phase = lane.extraFrames
  motion.chase.boost = phase + boost - lane.extraFrames
}
function advancePack(now) {
  runClock(now)
  if (motion.chase) {
    const { lane, start, end, at, duration, phase, boost } = motion.chase
    const t = Math.min(1, Math.max(0, (motion.runMs - at) / duration)),
      p = pursuit(t)
    lane.visibleSteps = start + (end - start) * p
    lane.extraFrames = phase + boost * p
    if (t === 1) motion.chase = null
  }
  for (const l of lanes) {
    const period = 116 + ((l.index * 13) % 24)
    l.frame = Math.floor(motion.runMs / period + l.extraFrames + l.index * 1.73)
  }
  trackLeaders(lanes.map((l) => l.visibleSteps))
  // ResizeObserver will draw this frame with the new camera before paint.
  if (!trayMoving || board.getBoundingClientRect().height === cameraState.camera?.h) drawPositions()
}
function runTick(now) {
  if (motion.runSince === null) return
  advancePack(now)
  cameraState.motionFrame = requestAnimationFrame(runTick)
}
function finishMotion(lane) {
  if (motion.chase) {
    lane.visibleSteps = motion.chase.end
    lane.extraFrames = motion.chase.phase + motion.chase.boost
    motion.chase = null
  }
  if (raceState.finished) {
    stopRaceAudio(0.3)
    clearEffects()
    playEffect(gameState.match.round === 4 ? 'finale' : 'podium', 0.82)
    stopRunning()
    trackLeaders(lanes.map((l) => l.steps))
    drawPositions()
    showCrossing(lane)
  }
}
function moveRunner(lane) {
  const now = performance.now(),
    start = lane.visibleSteps,
    end = lane.steps
  const win = end === FINISH
  runClock(now)
  motion.cruiseMs = nextInterval()
  const duration = win
    ? Math.max(
        1550,
        Math.min(2350, timing.winningMove - (now - raceClock.rollStarted) + 180 * (end - start - 1)),
      )
    : Math.max(280, raceClock.rollStarted + motion.cruiseMs - now)
  aimFront(lane.index)
  if (reduce.matches) {
    lane.visibleSteps = end
    progress.visualTurn = raceState.rolls
    trackLeaders(lanes.map((l) => l.steps))
    drawPositions()
    return win ? TURN_MS : duration
  }
  const expectedThrow = Math.min(1080, throwLimit())
  const span = win ? duration : duration + expectedThrow
  const boost = (span / 1000) * (5.7 + Math.min(3, end - start - 1) * 1.2)
  const finishFrom = win ? packMetres() : null
  motion.chase = {
    lane,
    start,
    end,
    at: motion.runMs,
    duration: span,
    phase: lane.extraFrames,
    boost,
    finishFrom,
  }

  if (raceState.automatic || win) startRunning()
  return duration
}

export { finishMotion, moveRunner, resetRunning, runClock, startRunning, stopRunning, syncThrow }
