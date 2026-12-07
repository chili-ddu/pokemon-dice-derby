import { DicePhysics } from '../vendor/dice-physics.js'
import { FINISH, timing } from './rules.ts'
import { portraits } from '../assets/sprites.js'
import { armBell, cue } from '../audio/sound.js'
import { laneColors, teams } from '../data/entrants.js'
import { vipCatalog } from '../data/trainers.js'
import { drawDice, shakeTray, trayRest } from '../dice/tray.js'
import { BettingMatch, buildSpots } from './betting.js'
import { runBotBets } from './bots.js'
import { landThrow, reset, setAuto } from './race.js'
import { raceClock, raceState, throwState } from './raceState.js'
import { gameState } from './state.js'
import { ui } from '../locales/language.js'
import { publishGame } from '../network/mirror.js'
import { isLeader, session } from '../network/session.js'
import { trackLeaders } from '../stadium/camera.js'
import { enterIntro, introState, setView, waitOnGrid } from '../stadium/intro.js'
import { startRunning } from '../stadium/movement.js'
import { progress } from '../stadium/progress.ts'
import { aimFront, drawPositions } from '../stadium/renderer.js'
import {
  formAt,
  highlightRoll,
  lanes,
  liveFace,
  liveProfile,
  paint,
  renderRollCounts,
} from '../stadium/runners.js'
import { cameraState, motion } from '../stadium/state.js'
import { reduce } from '../stadium/track.js'
import { paintBets, renderSpots } from '../ui/board.js'
import { spotList } from '../ui/elements.js'
import { legacyMinPercent, setTrayStep, trayState } from '../ui/layout.js'

// A single atomic snapshot includes the race, the table, and any throw already
// committed by the physics engine. All clocks are relative to the open page.
function raceSnapshot() {
  const now = performance.now()
  const { spots, slots, ...table } = gameState.match
  const props = spots.filter((s) => s.tab === 'prop').map((s) => Number(s.id.slice(1)))
  const state = {
    version: 1,
    table,
    props,
    viewer: gameState.viewer,
    rolls: raceState.rolls,
    previous: raceState.previous,
    streak: raceState.streak,
    preparing: raceClock.preparing,
    delay: raceClock.deadline ? Math.max(0, raceClock.deadline - now) : raceClock.pausedDelay,
    botLeft: throwState.botDue ? Math.max(0, throwState.botDue - now) : throwState.botLeft,
    // Music time stays independent of reduced-motion animation clocks.
    raceMusicMs: cue?.name === 'race' ? Math.max(0, now - cue.epoch) : motion.runMs,
    finishMusicMs: cue?.name === 'finish' ? Math.max(0, now - cue.epoch) : 0,
    runMs: motion.runMs,
    cruiseMs: motion.cruiseMs,
    visualTurn: progress.visualTurn,
    sprintTurn: progress.sprintTurn,
    wide: cameraState.wide,
    racers: lanes.map(({ visibleSteps, extraFrames, pacePhase, frame }) => ({
      visibleSteps,
      extraFrames,
      pacePhase,
      frame,
    })),
    chase: motion.chase && { ...motion.chase, lane: motion.chase.lane.index },
    dice: trayRest,
    throwing: throwState.pendingThrow && { ...throwState.pendingThrow, elapsed: throwElapsed(now) },
    trayStep: trayState.trayStep,
    scroll: spotList.scrollTop,
  }
  return state
}
function saveGame() {
  if (isLeader() && session.room.playing && !session.applying) publishGame()
}
function scheduleBots(ms) {
  clearTimeout(motion.botTimer)
  throwState.botLeft = null
  throwState.botDue = performance.now() + ms
  motion.botTimer = setTimeout(() => {
    throwState.botDue = 0
    runBotBets()
    saveGame()
  }, ms)
}
function throwElapsed(now) {
  return throwState.pendingThrow.at === null
    ? throwState.pendingThrow.elapsed
    : Math.min(throwState.pendingThrow.duration, Math.max(0, now - throwState.pendingThrow.at))
}
function tailFrames(path, t) {
  return path.slice(Math.floor(Math.max(0, Math.min(1, t)) * (path.length - 1)))
}
function playThrow() {
  const t = throwState.pendingThrow
  const remaining = reduce.matches ? 0 : Math.max(0, t.duration - t.elapsed)
  t.at = performance.now() - t.elapsed
  raceState.busy = true
  const paths = t.paths.map((path) => tailFrames(path, t.elapsed / (t.duration || 1)))
  drawDice(paths, remaining)
  if (remaining && t.elapsed < t.shakeMs) {
    shakeTray({ motion: tailFrames(t.motion, t.elapsed / t.shakeMs), shakeMs: t.shakeMs - t.elapsed })
  }
  throwState.throwTimer = setTimeout(landThrow, remaining)
  saveGame()
}
function resetSaveTimers() {
  throwState.pendingThrow = null
  throwState.botDue = 0
  throwState.botLeft = null
  spotList.inert = false
  raceState.busy = false
}
function resumeGame() {
  spotList.inert = false
  if (raceClock.preparing) {
    armBell()
    introState.introEpoch = performance.now() - (timing.opening - raceClock.pausedDelay)
  }
  if (throwState.botLeft !== null) scheduleBots(throwState.botLeft)
  if (throwState.pendingThrow) {
    raceClock.rollStarted = performance.now() - throwState.pendingThrow.elapsed || -1
    raceState.automatic = true
    startRunning()
    playThrow()
  } else {
    setAuto(true)
    if (raceClock.preparing) waitOnGrid(performance.now())
  }
  saveGame()
}
function restoreGame(s) {
  const m = s.table
  const nine = (a) => Array.isArray(a) && a.length === lanes.length
  if (
    s.version !== 1 ||
    !['ready', 'running', 'settled', 'draft'].includes(m.phase) ||
    !Number.isInteger(m.round) ||
    m.round < 1 ||
    m.round > 4 ||
    !nine(m.steps) ||
    !nine(s.racers) ||
    !nine(m.winsByLane) ||
    !m.steps.every((x) => Number.isInteger(x) && x >= 0 && x <= FINISH) ||
    !m.players[s.viewer] ||
    s.props.length !== 5 ||
    s.dice.length !== 2 ||
    !m.players.every((p) => p.cards.every((id) => vipCatalog[id]) && Array.isArray(p.tokens))
  )
    throw Error('save')
  const restored = Object.assign(Object.create(BettingMatch.prototype), m)
  restored.spots = buildSpots(s.props, m.exotics)
  restored.slots = new Map(restored.spots.map((spot) => [spot.id, spot]))
  if (!m.bets.every((b) => restored.slots.has(b.spot) && m.players[b.player]?.tokens[b.token]))
    throw Error('bets')
  gameState.match = restored
  reset()
  gameState.viewer = s.viewer
  raceState.rolls = s.rolls
  raceState.previous = s.previous
  raceState.streak = s.streak
  renderRollCounts()
  motion.runMs = s.runMs
  progress.visualTurn = s.visualTurn
  motion.cruiseMs = s.cruiseMs
  progress.sprintTurn = s.sprintTurn
  raceState.finished = !!gameState.match.result
  raceClock.preparing = s.preparing
  raceClock.pausedDelay = s.delay
  throwState.botLeft = s.botLeft
  raceClock.rollStarted = raceState.rolls || s.throwing ? -1 : 0
  for (const l of lanes) {
    const r = s.racers[l.index]
    l.steps = gameState.match.steps[l.index]
    l.visibleSteps = raceState.finished ? l.steps : r.visibleSteps
    l.extraFrames = r.extraFrames
    l.pacePhase = r.pacePhase
    paint(l)
    l.frame = r.frame
    l.token.classList.toggle('active', raceState.previous === l.index)
  }
  if (!raceState.finished && s.chase) motion.chase = { ...s.chase, lane: lanes[s.chase.lane] }
  throwState.pendingThrow = s.throwing && { ...s.throwing, at: null }
  const poses = throwState.pendingThrow
    ? throwState.pendingThrow.paths.map(
        (path) =>
          tailFrames(path, throwState.pendingThrow.elapsed / (throwState.pendingThrow.duration || 1))[0],
      )
    : s.dice
  // Recreate the physics library's Quaternion instances for the next throw.
  const initial = DicePhysics.initial()
  drawDice(
    poses.map((p, i) => [{ ...p, q: Object.assign(initial[i].q, p.q) }]),
    0,
  )
  if (raceState.previous >= 0) {
    const lane = lanes[raceState.previous],
      [, id, name] = formAt(lane)
    liveFace.src = portraits[id].Happy
    liveFace.alt = ui(name)
    liveProfile.style.setProperty('--team', teams[laneColors[raceState.previous]].ink)
    liveProfile.hidden = false
    if (!throwState.pendingThrow) highlightRoll(raceState.previous)
    if (!raceState.finished) aimFront(raceState.previous)
  }
  // Older saves kept the freely dragged height as a percentage.
  const oldStep = s.trackPercent === 100 ? 2 : s.trackPercent <= legacyMinPercent() + 1 ? 0 : 1
  setTrayStep([0, 1, 2].includes(s.trayStep) ? s.trayStep : oldStep)
  renderSpots()
  paintBets()
  spotList.scrollTop = s.scroll
  if (gameState.match.phase === 'ready') enterIntro()
  setView(s.wide)
  trackLeaders(lanes.map((l) => l.visibleSteps))
  cameraState.pan = null
  drawPositions()
}
function initSnapshot() {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) saveGame()
  })
}

export {
  initSnapshot,
  playThrow,
  raceSnapshot,
  resetSaveTimers,
  restoreGame,
  resumeGame,
  saveGame,
  scheduleBots,
  tailFrames,
}
