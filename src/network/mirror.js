import { timing } from '../game/rules.ts'
import { portraits } from '../assets/sprites.js'
import { reportGameplay } from '../analytics/gameplay.js'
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
import { drawDice, shakeTray } from '../dice/tray.js'
import { setAuto } from '../game/race.js'
import { raceClock, raceState } from '../game/raceState.js'
import { raceSnapshot, restoreGame, resumeGame, tailFrames } from '../game/snapshot.js'
import { gameState } from '../game/state.js'
import { ui } from '../locales/language.js'
import { connection, isLeader, mySeat, session } from './session.js'
import { broadcast } from './sync.js'
import { currentView, trackLeaders, winnerShotMs } from '../stadium/camera.js'
import { introState, leaveIntro, quietWindow, settleGrid, waitOnGrid } from '../stadium/intro.js'
import { finishMotion, startRunning, stopRunning, syncThrow } from '../stadium/movement.js'
import { progress } from '../stadium/progress.ts'
import { aimFront, drawPositions } from '../stadium/renderer.js'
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
import { modal } from '../ui/elements.js'
import { enterRaceLayout, trayState } from '../ui/layout.js'
import { revealGame } from '../ui/loading.js'
import { haltView } from '../ui/lobby.js'
import { dismissPicker } from '../ui/picker.js'
import { resultsDialog } from '../ui/scores.js'
import { onlineDraft } from '../ui/trainers.js'

function publishGame() {
  if (!isLeader() || !session.room.playing || session.applying) return
  session.room.game = raceSnapshot()
  session.room.game.viewer = 0
  session.room.game.scroll = 0
  session.room.game.trayStep = 1
  session.room.game.wide = false
  broadcast()
  reportGameplay(session.room, mySeat())
}
function syncRunningMusic(s) {
  // Live clients follow their own camera. A later snapshot must never rewind the music.
  if (cue?.name === 'race' || cue?.name === 'finish') return
  if (
    s.finishMusicMs > 0 ||
    (cameraState.camera && progress.sprintTurn !== null && finishInFrame(currentView()))
  ) {
    cueRaceAudio('finish', s.finishMusicMs || 0)
  } else cueRaceAudio('race', s.raceMusicMs ?? s.runMs)
}
function adoptGame(s, leader) {
  const following = connection.shownGame === session.room.gameId && gameState.match.round !== s.table.round
  const entering =
    (document.body.classList.contains('inHall') || following) &&
    s.preparing &&
    s.delay > timing.opening - 1500
  const introTime = following ? 0 : performance.now() - introState.introEpoch
  session.applying = true
  haltView()
  enterRaceLayout()
  const state = {
    ...s,
    viewer: Math.max(0, mySeat()),
    trayStep: following ? 1 : trayState.trayStep,
    wide: false,
    scroll: 0,
  }
  restoreGame(state)
  paintBets()
  connection.shownGame = session.room.gameId
  session.lastPhase = gameState.match.phase
  connection.turnSeen = raceState.rolls
  connection.castSeen = -1
  if (raceState.finished) {
    resultsDialog()
  } else if (gameState.match.phase === 'running') {
    if (leader) {
      resumeGame()
    } else if (s.throwing) {
      mirrorCast(s)
    } else if (raceClock.preparing) {
      raceClock.pausedDelay = s.delay
      raceClock.deadline = performance.now() + s.delay
      if (entering) {
        introState.introEpoch = performance.now() - introTime
        leaveIntro()
      } else {
        if (s.delay <= quietWindow) settleGrid()
        waitOnGrid(performance.now())
      }
    } else startRunning()
  } else if (leader && gameState.match.canStart()) setAuto(true)
  if (gameState.match.phase === 'running') {
    if (raceClock.preparing) syncOpeningSound(s.delay)
    else syncRunningMusic(s)
  }
  session.applying = false
  revealGame()
}
function mirrorCast(s, live = false) {
  if (connection.castSeen === s.rolls) return
  if (raceClock.preparing) startBell()
  const t = s.throwing,
    ms = reduce.matches ? 0 : Math.max(0, t.duration - t.elapsed)
  if (live) diceSound(ms)
  connection.castSeen = s.rolls
  raceClock.preparing = false
  raceClock.rollStarted = performance.now() - t.elapsed || -1
  motion.cruiseMs = s.cruiseMs
  startRunning()
  syncThrow(ms)
  highlightRoll()
  drawDice(
    t.paths.map((p) => tailFrames(p, t.elapsed / (t.duration || 1))),
    ms,
  )
  if (ms && t.elapsed < t.shakeMs)
    shakeTray({ motion: tailFrames(t.motion, t.elapsed / t.shakeMs), shakeMs: t.shakeMs - t.elapsed })
}
function mirrorGame() {
  const s = session.room.game,
    m = s.table,
    seat = Math.max(0, mySeat())
  if (
    connection.shownGame !== session.room.gameId ||
    gameState.match.round !== m.round ||
    m.players.length !== gameState.match.players.length ||
    s.rolls > connection.turnSeen + 1
  ) {
    adoptGame(s, false)
    return
  }
  const phaseBefore = session.lastPhase,
    wasClosed = gameState.match.closed
  Object.assign(gameState.match, m)
  gameState.viewer = seat
  session.lastPhase = m.phase
  saveResult()
  if (m.phase === 'running' && phaseBefore === 'ready') {
    leaveIntro()
    raceClock.preparing = true
    modal.close()
  }
  if (s.preparing) {
    raceClock.preparing = true
    syncOpeningSound(s.delay)
    raceClock.pausedDelay = s.delay
    raceClock.deadline = performance.now() + s.delay
    if (s.delay <= quietWindow) settleGrid()
  }
  if (s.throwing) mirrorCast(s, true)
  if (!s.preparing && m.phase === 'running') {
    raceClock.preparing = false
    syncRunningMusic(s)
    if (!wasClosed && m.closed) ringBetBell('closed')
  }
  if (s.rolls > connection.turnSeen) {
    connection.turnSeen = raceState.rolls = s.rolls
    raceState.streak = s.streak
    raceState.previous = s.previous
    if (raceState.streak % 2 === 0) playEffect('star', 0.58)
    renderRollCounts()
    if (motion.chase) finishMotion(motion.chase.lane)
    for (const l of lanes) {
      l.steps = m.steps[l.index]
      l.token.classList.toggle('active', l.index === raceState.previous)
    }
    const l = lanes[raceState.previous],
      [, id, name] = formAt(l)
    highlightRoll(raceState.previous)
    cheerFor(raceState.previous)
    drawDice(
      s.dice.map((d) => [d]),
      0,
    )
    liveFace.src = portraits[id].Happy
    liveFace.alt = ui(name)
    liveProfile.hidden = false
    liveProfile.style.setProperty('--team', teams[laneColors[raceState.previous]].ink)
    refreshRanks()
    motion.runMs = s.runMs
    motion.runSince = performance.now()
    motion.cruiseMs = s.cruiseMs
    progress.visualTurn = s.visualTurn
    progress.sprintTurn = s.sprintTurn
    for (const lane of lanes) {
      const r = s.racers[lane.index]
      lane.visibleSteps = r.visibleSteps
      lane.extraFrames = r.extraFrames
    }
    motion.chase = s.chase && { ...s.chase, lane: lanes[s.chase.lane] }
    if (reduce.matches || !motion.chase) {
      l.visibleSteps = l.steps
      motion.chase = null
    }
    aimFront(raceState.previous)
    trackLeaders(lanes.map((l) => l.visibleSteps))
    drawPositions()
    if (m.phase === 'settled') {
      raceState.finished = true
      dismissPicker()
      const ms = motion.chase ? Math.max(0, motion.chase.duration - (motion.runMs - motion.chase.at)) : 0
      motion.finishTimer = setTimeout(() => {
        finishMotion(l)
        motion.finishTimer = setTimeout(() => {
          resultsDialog()
        }, winnerShotMs())
      }, ms)
    }
  }
  if (m.phase === 'draft' && phaseBefore !== 'draft') {
    stopRaceAudio()
    clearTimeout(motion.finishTimer)
    stopRunning()
    raceState.finished = true
    onlineDraft()
  }
  paintBets()
}

export { adoptGame, mirrorGame, publishGame }
