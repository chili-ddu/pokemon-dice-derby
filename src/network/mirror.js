import { timing, pastBetLine, TURN_MS, RESULT_MS, FINAL_MS } from '../game/rules.ts'
import { portraits } from '../assets/sprites.js'
import {
  cue,
  cueRaceAudio,
  diceSound,
  finishInFrame,
  playEffect,
  ringBetBell,
  startBell,
  stopRaceAudio,
  syncOpeningSound,
} from '../audio/sound.js'
import { laneColors, teams } from '../data/entrants.js'
import { drawDice, shakeTray, trayRest } from '../dice/tray.js'
import { DicePhysics } from '../vendor/dice-physics.js'
import { orient } from '../dice/outcome.js'
import { raceClock, raceState } from '../game/raceState.js'
import { restoreGame } from '../game/snapshot.js'
import { gameState } from '../game/state.js'
import { locale, ui } from '../locales/language.js'
import { connection, mySeat, session } from './session.js'
import { currentView } from '../stadium/camera.js'
import { introState, leaveIntro, quietWindow, settleGrid, waitOnGrid } from '../stadium/intro.js'
import { finishMotion, moveRunner, startRunning, stopRunning, syncThrow } from '../stadium/movement.js'
import { progress } from '../stadium/progress.ts'
import { aimFront } from '../stadium/renderer.js'
import {
  formAt,
  highlightRoll,
  lanes,
  liveFace,
  liveProfile,
  renderRollCounts,
} from '../stadium/runners.js'
import { cameraState, motion } from '../stadium/state.js'
import { reduce } from '../stadium/track.js'
import { saveResult } from '../storage/records.js'
import { cheerFor, paintBets, refreshRanks } from '../ui/board.js'
import { enterRaceLayout, setTrayStep } from '../ui/layout.js'
import { statusText, detail } from '../ui/elements.js'
import { revealGame } from '../ui/loading.js'
import { haltView } from '../ui/lobby.js'
import { dismissPicker } from '../ui/picker.js'
import { resultsDialog } from '../ui/scores.js'
import { onlineDraft } from '../ui/trainers.js'

function showRunner(i) {
  const [, id, name] = formAt(lanes[i])
  liveFace.src = portraits[id].Happy
  liveFace.alt = ui(name)
  const [a, b] = session.room.game.dice
  statusText.textContent = ui(name) + (gameState.match.result ? (locale.english ? ' wins!' : ' 우승!') : '')
  detail.textContent = a + ' + ' + b + ' = ' + (a + b)
  liveProfile.hidden = false
  liveProfile.style.setProperty('--team', teams[laneColors[i]].ink)
  refreshRanks()
}
function adoptGame(s, now) {
  const following = connection.shownGame === session.room.gameId && gameState.match.round !== s.table.round
  const entering = document.body.classList.contains('inHall') || following
  const introTime = following ? 0 : performance.now() - introState.introEpoch
  session.applying = true
  try {
    haltView()
    enterRaceLayout()
    if (following) setTrayStep(1)
    restoreGame(s, Math.max(0, mySeat()), now)
    connection.shownGame = session.room.gameId
    session.lastPhase = s.table.phase
    connection.turnSeen = s.rolls
    if (s.previous >= 0) showRunner(s.previous)
    if (raceState.finished) {
      resultsDialog()
    } else if (!s.rolls) {
      const left = Math.max(0, s.firstAt - now)
      raceClock.deadline = performance.now() + left
      introState.introEpoch = performance.now() - introTime
      if (entering && left > timing.opening - 1500) leaveIntro()
      else waitOnGrid(performance.now())
      syncOpeningSound(left)
      const quiet = () => {
        if (!raceClock.preparing) return
        syncOpeningSound(quietWindow)
        settleGrid()
      }
      if (left <= quietWindow) quiet()
      else raceClock.quietTimer = setTimeout(quiet, left - quietWindow)
    } else {
      aimFront(s.previous)
      startRunning()
      cueRaceAudio(
        cameraState.camera && progress.sprintTurn !== null && finishInFrame(currentView())
          ? 'finish'
          : 'race',
        motion.runMs,
      )
    }
  } finally {
    session.applying = false
  }
  revealGame()
}
function cast(s) {
  clearTimeout(raceClock.revealTimer)
  if (raceClock.preparing) startBell()
  raceClock.preparing = false
  raceClock.rollStarted = performance.now()
  if (cue?.name !== 'race' && cue?.name !== 'finish') cueRaceAudio('race')
  startRunning()
  highlightRoll()
  statusText.textContent = locale.english ? 'Rolling…' : '주사위 굴리는 중…'
  detail.textContent = ''
  const ms = reduce.matches ? 0 : s.castMs
  const throwResult = ms ? DicePhysics.simulate(trayRest) : null
  const paths = throwResult?.paths ?? trayRest.map((p) => [p])
  syncThrow(ms)
  diceSound(ms)
  drawDice(
    paths.map((path, i) => orient(path, s.dice[i])),
    ms,
  )
  if (ms)
    shakeTray({ motion: throwResult.motion, shakeMs: (throwResult.shakeMs * ms) / throwResult.duration })
  raceClock.revealTimer = setTimeout(() => revealRoll(s), ms)
}
function revealRoll(s) {
  const m = s.table
  if (motion.chase) finishMotion(motion.chase.lane)
  Object.assign(raceState, { rolls: s.rolls, previous: s.previous, streak: s.streak })
  if (s.streak % 2 === 0) playEffect('star', 0.58)
  renderRollCounts()
  for (const lane of lanes) {
    lane.steps = m.steps[lane.index]
    lane.token.classList.toggle('active', lane.index === s.previous)
  }
  highlightRoll(s.previous)
  cheerFor(s.previous)
  showRunner(s.previous)
  motion.cruiseMs = s.cruiseMs
  const expected = Math.min(1080, (pastBetLine(m.steps) >= 2 ? timing.closed : s.cruiseMs) - TURN_MS - 150)
  const lane = lanes[s.previous]
  const duration = moveRunner(lane, expected)
  if (m.phase === 'settled') {
    raceState.finished = true
    dismissPicker()
    motion.finishTimer = setTimeout(() => {
      finishMotion(lane)
      const resultAt = gameState.match.stageUntil - (m.round === 4 ? FINAL_MS : RESULT_MS)
      motion.finishTimer = setTimeout(resultsDialog, Math.max(0, resultAt - Date.now()))
    }, duration)
  }
}
export function mirrorGame(now) {
  const s = session.room.game,
    m = s.table
  if (
    connection.shownGame !== session.room.gameId ||
    gameState.match.round !== m.round ||
    s.rolls > connection.turnSeen + 1 ||
    s.rolls < connection.turnSeen ||
    (s.rolls > connection.turnSeen &&
      (raceState.rolls !== connection.turnSeen || now - s.rolledAt > s.castMs))
  ) {
    adoptGame(s, now)
    return
  }
  const phaseBefore = session.lastPhase,
    wasClosed = gameState.match.closed
  Object.assign(gameState.match, m)
  session.lastPhase = m.phase
  if (s.rolls > connection.turnSeen) {
    connection.turnSeen = s.rolls
    if (!wasClosed && m.closed && m.phase === 'running') ringBetBell('closed')
    saveResult()
    cast(s)
  }
  if (m.phase === 'draft' && phaseBefore !== 'draft') {
    stopRaceAudio()
    clearTimeout(raceClock.revealTimer)
    clearTimeout(motion.finishTimer)
    stopRunning()
    raceState.finished = true
    onlineDraft()
  }
  paintBets()
}
