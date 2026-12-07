import { DicePhysics } from '../vendor/dice-physics.js'
import {
  FINISH,
  SPRINT_STEP,
  TURN_MS,
  advance,
  laneForSum,
  metresAt,
  pastBetLine,
  timing,
} from './rules.ts'
import { portraits } from '../assets/sprites.js'
import {
  clearEffects,
  diceSound,
  playEffect,
  ringBetBell,
  startBell,
  stopRaceAudio,
  syncOpeningSound,
} from '../audio/sound.js'
import { laneColors, teams } from '../data/entrants.js'
import { resetDice, trayRest } from '../dice/tray.js'
import { runBotBets } from './bots.js'
import { raceClock, raceState, throwState } from './raceState.js'
import { clearIntermission, ownsClock } from './rounds.js'
import { playThrow, resetSaveTimers, saveGame, scheduleBots } from './snapshot.js'
import { gameState } from './state.js'
import { locale, ui } from '../locales/language.js'
import { resetShot, winnerShotMs } from '../stadium/camera.js'
import { STRAIGHT_START } from '../stadium/geometry.ts'
import { enterIntro, leaveIntro, quietWindow, settleGrid } from '../stadium/intro.js'
import {
  finishMotion,
  moveRunner,
  resetRunning,
  runClock,
  startRunning,
  stopRunning,
  syncThrow,
} from '../stadium/movement.js'
import { sharedDistance } from '../stadium/progress.ts'
import { drawPositions } from '../stadium/renderer.js'
import {
  formAt,
  highlightRoll,
  lanes,
  liveDistance,
  liveFace,
  liveProfile,
  paint,
  renderRollCounts,
} from '../stadium/runners.js'
import { cameraState, motion } from '../stadium/state.js'
import { creditedMetres, remaining, showDistance } from '../stadium/track.js'
import { saveResult } from '../storage/records.js'
import {
  cheerFor,
  cheerState,
  paintBets,
  refreshRanks,
  renderSpots,
  updateMarket,
  updateProfile,
} from '../ui/board.js'
import { detail, statusText } from '../ui/elements.js'
import { setTrayStep } from '../ui/layout.js'
import { dismissPicker } from '../ui/picker.js'
import { resultsDialog } from '../ui/scores.js'

// Milliseconds between the starts of two throws, including the dice and race animations.
function nextInterval() {
  if (gameState.match.closed) return timing.closed
  const lead = Math.max(...gameState.match.steps)
  // Use the confirmed roll, independent of animation progress and individual sprite drift.
  const onStraight =
    lead >= SPRINT_STEP || sharedDistance(lead, raceState.rolls) + metresAt(lead) >= STRAIGHT_START
  return onStraight ? timing.straight : timing.curve
}
function beginRace() {
  const fresh = gameState.match.phase === 'ready'
  if (raceState.finished || !gameState.match.start()) return false
  if (fresh) {
    leaveIntro()
    paintBets()
  }
  return true
}
function scheduleRoll(delay) {
  clearTimeout(raceState.autoTimer)
  raceClock.pausedDelay = null
  raceClock.deadline = performance.now() + Math.max(0, delay)
  function tick() {
    if (!raceState.automatic || raceState.finished) return
    const left = raceClock.deadline - performance.now()
    if (left <= 0) {
      raceClock.deadline = 0
      if (raceClock.preparing) startBell()
      roll()
      return
    }
    if (raceClock.preparing) {
      syncOpeningSound(left)
      if (left <= quietWindow) settleGrid()
      const seconds = Math.ceil(left / 1000)
      runBotBets(10 - seconds)
      saveGame()

      raceState.autoTimer = setTimeout(tick, Math.max(1, Math.ceil(left - (seconds - 1) * 1000)))
    } else raceState.autoTimer = setTimeout(tick, Math.ceil(left))
  }
  tick()
}
function setAuto(enabled) {
  const fresh = gameState.match.phase === 'ready'
  if (enabled && !beginRace()) return
  clearTimeout(raceState.autoTimer)
  raceClock.deadline = 0
  raceState.automatic = enabled
  if (!enabled && !raceState.finished) stopRunning()
  if (enabled && !fresh && !raceClock.preparing && raceClock.rollStarted) startRunning()
  if (!enabled || raceState.busy) return
  if (fresh) raceClock.preparing = true
  scheduleRoll(fresh ? timing.opening : (raceClock.pausedDelay ?? 0))
  saveGame()
}
function throwLimit() {
  // Two runners over the line means this throw could close betting immediately.
  const budget = pastBetLine(gameState.match.steps) >= 2 ? timing.closed : motion.cruiseMs
  return budget - TURN_MS - 150
}
function roll() {
  if (raceState.busy || !beginRace()) return
  clearTimeout(raceState.autoTimer)
  raceClock.deadline = 0
  raceClock.pausedDelay = null
  raceClock.preparing = false

  raceClock.rollStarted = performance.now()
  runClock(raceClock.rollStarted)
  motion.cruiseMs = nextInterval()
  startRunning()
  raceState.busy = true
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  highlightRoll()
  statusText.textContent = locale.english ? 'Rolling…' : '주사위 굴리는 중…'
  detail.textContent = locale.english
    ? 'The total picks the next racer.'
    : '두 눈의 합으로 다음 선수가 결정돼.'
  const throwResult = DicePhysics.simulate(trayRest)
  const maxDiceMs = throwLimit()
  const duration = reduced
    ? 0
    : raceState.automatic
      ? Math.min(throwResult.duration, maxDiceMs)
      : throwResult.duration
  syncThrow(duration)
  throwState.pendingThrow = {
    paths: throwResult.paths,
    motion: throwResult.motion,
    duration,
    elapsed: 0,
    shakeMs: (throwResult.shakeMs * duration) / throwResult.duration,
  }
  diceSound(duration)
  playThrow()
}
function landThrow() {
  throwState.pendingThrow = null
  if (motion.chase) finishMotion(motion.chase.lane)
  const [first, second] = trayRest.map((pose) => DicePhysics.topFace(pose).value)
  statusText.textContent = first + ' + ' + second + ' = ' + (first + second)
  detail.textContent = locale.english ? 'Dice result' : '주사위 결과'
  const sum = first + second,
    idx = laneForSum(sum)
  const nextStreak = raceState.previous === idx ? raceState.streak + 1 : 1
  const forecast = lanes.map((l) => l.steps)
  forecast[idx] = advance(forecast[idx], nextStreak, lanes[idx].bonus)
  const wasClosed = gameState.match.closed
  highlightRoll(idx)
  cheerFor(idx)
  gameState.match.position(forecast, sum, nextStreak % 2 === 0 && lanes[idx].bonus > 0)
  if (gameState.match.phase === 'settled') saveResult()
  // The bell signals the common cutoff even with a late-bet trainer.
  if (!wasClosed && gameState.match.closed && gameState.match.phase === 'running') ringBetBell('closed')
  if (wasClosed !== gameState.match.closed || gameState.match.phase === 'settled') {
    paintBets()
  } else {
    // Preserve touch targets while dice roll and the player scrolls the board.
    updateMarket()
  }

  resolveRoll(first, second, idx, nextStreak)
  saveGame()
}
function resolveRoll(first, second, laneIndex, nextStreak) {
  const sum = first + second
  const lane = lanes[laneIndex]
  raceState.streak = nextStreak
  raceState.previous = laneIndex
  renderRollCounts()
  if (raceState.streak % 2 === 0) playEffect('star', 0.58)
  const bonus = nextStreak % 2 === 0 && lane.bonus > 0
  const oldSteps = lane.steps
  lane.steps = gameState.match.steps[laneIndex]
  raceState.rolls++
  const [, id, name] = formAt(lane)
  paint(lane)
  const runDuration = moveRunner(lane)
  liveFace.src = portraits[id].Happy
  liveFace.alt = (locale.english ? 'Roll ' : '주사위 합 ') + sum + ' · ' + ui(name)
  liveProfile.style.setProperty('--team', teams[laneColors[laneIndex]].ink)
  liveProfile.hidden = false
  showDistance(liveDistance, creditedMetres(lane.steps))
  updateProfile(laneIndex)
  refreshRanks()
  lanes.forEach((l) => l.token.classList.toggle('active', l === lane))
  statusText.textContent =
    ui(name) +
    (locale.english ? ' · Remaining ' : ' · 남은 거리 ') +
    remaining(oldSteps) +
    ' → ' +
    remaining(lane.steps)
  detail.textContent =
    first +
    ' + ' +
    second +
    ' = ' +
    sum +
    (bonus ? (locale.english ? ' · Streak bonus!' : ' · 연속 보너스!') : '')
  if (lane.steps === FINISH) {
    raceState.finished = true
    setAuto(false)
    motion.finishTimer = setTimeout(() => {
      finishMotion(lane)
      statusText.textContent =
        '🏁 ' +
        ui(name) +
        (locale.english ? ' wins! · Remaining ' : ' 우승! · 남은 거리 ') +
        remaining(lane.steps)
      // Give the crossing a clean beat before the results cover the track.
      motion.finishTimer = setTimeout(() => {
        raceState.busy = false
        resultsDialog()
      }, winnerShotMs())
    }, runDuration)
    return
  }
  raceState.busy = false
  // Keep bot decisions on their existing clock, independent of the longer shot.
  if (ownsClock() && gameState.match.players.some((p) => p.bot))
    scheduleBots(Math.max(0, Math.min(TURN_MS, runDuration - 30)))
  if (raceState.automatic)
    scheduleRoll(Math.max(0, raceClock.rollStarted + motion.cruiseMs - performance.now()))
  else raceClock.pausedDelay = runDuration
}
function reset() {
  stopRaceAudio()
  clearEffects()
  clearIntermission()
  resetSaveTimers()
  liveProfile.hidden = true
  liveFace.removeAttribute('src')
  liveFace.alt = ''
  clearTimeout(raceState.autoTimer)
  raceClock.deadline = 0
  raceClock.pausedDelay = null
  raceClock.preparing = false
  highlightRoll()
  clearTimeout(cheerState.cheerTimer)
  cheerState.cheeringLane = -1
  raceState.previous = -1
  raceState.streak = 0
  raceState.rolls = 0
  raceState.finished = false
  raceClock.rollStarted = 0
  resetRunning()
  resetShot()
  renderRollCounts()
  cancelAnimationFrame(cameraState.motionFrame)
  lanes.forEach((l) => {
    l.steps = 0
    l.visibleSteps = 0
    l.token.classList.remove('active')
    paint(l)
  })
  drawPositions()
  statusText.textContent = locale.english ? 'Get ready!' : '출발 준비!'
  detail.textContent = locale.english
    ? 'The dice total picks the racer.'
    : '주사위 두 개의 합으로 달릴 선수가 정해져.'
  setAuto(false)
  resetDice()
}
function startRound() {
  dismissPicker()
  reset()
  setTrayStep(1)
  enterIntro()
  gameState.viewer = 0
  renderSpots()
  paintBets()
  saveGame()
}

export { landThrow, nextInterval, reset, setAuto, startRound, throwLimit }
