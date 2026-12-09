import { clearEffects, stopRaceAudio } from '../audio/sound.js'
import { resetDice } from '../dice/tray.js'
import { raceClock, raceState } from './raceState.js'
import { clearIntermission } from './rounds.js'
import { gameState } from './state.js'
import { locale } from '../locales/language.js'
import { resetShot } from '../stadium/camera.js'
import { enterIntro } from '../stadium/intro.js'
import { resetRunning } from '../stadium/movement.js'
import { drawPositions } from '../stadium/renderer.js'
import { highlightRoll, lanes, liveFace, liveProfile, paint, renderRollCounts } from '../stadium/runners.js'
import { cameraState } from '../stadium/state.js'
import { cheerState, paintBets, renderSpots } from '../ui/board.js'
import { detail, statusText } from '../ui/elements.js'
import { setTrayStep } from '../ui/layout.js'
import { dismissPicker } from '../ui/picker.js'

function reset() {
  stopRaceAudio()
  clearEffects()
  clearIntermission()
  liveProfile.hidden = true
  liveFace.removeAttribute('src')
  liveFace.alt = ''
  clearTimeout(raceClock.quietTimer)
  clearTimeout(raceClock.revealTimer)
  raceClock.deadline = 0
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
}

export { reset, startRound }
