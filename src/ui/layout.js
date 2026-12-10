import { diceTray } from '../dice/tray.js'
import { gameState } from '../game/state.js'
import { locale, ui } from '../locales/language.js'
import { mySeat } from '../network/session.js'
import { frameTrack } from '../stadium/camera.js'
import { clearChat, expandChat } from './chat.js'
import { board, body, byId, modal, panel, spotList } from './elements.js'
import { stopBoardFlights } from './hand.js'
import { dismissPicker } from './picker.js'
import { viewport } from './viewport.js'

const boards = document.querySelector('.boards')
let trayMoving = false
// Target the real end of the grid, including chat margins and one or two rows of hands.
const panelResize = new ResizeObserver(() => {
  if (viewport.splitView || document.body.classList.contains('inHall')) return
  const reserved = spotList.getBoundingClientRect().top - panel.getBoundingClientRect().top
  boards.style.setProperty('--panel-base', reserved / viewport.gameScale + 'px')
})
const trackResize = new ResizeObserver(frameTrack)
const boardFlights = new Set()
const MIN_TRACK_HEIGHT = 101
const trayState = { trayStep: 1, swipe: null, pendingCollapse: null }
function legacyMinPercent() {
  const space =
    (boards.getBoundingClientRect().height - diceTray.getBoundingClientRect().height) / viewport.gameScale
  return Math.min(100, (100 * MIN_TRACK_HEIGHT) / Math.max(1, space))
}
function betBoardReadOnly() {
  // Use the actual seat. Spectators can share a display index with the first player.
  return gameState.match.closed && !gameState.match.eligible(gameState.match.players[mySeat()])
}
function syncTrayInput() {
  diceTray.inert =
    viewport.splitView || document.body.classList.contains('inHall') || !byId('chatHistory').hidden
  if (diceTray.inert) trayState.swipe = null
}
function setTrayStep(step, animate = false, { autoClose = false } = {}) {
  trayState.pendingCollapse = null
  syncTrayInput()
  if (step !== trayState.trayStep) stopBoardFlights()
  // Give an automatic two-stop slide enough time to pass through the normal height.
  boards.classList.toggle('auto-close', autoClose)
  boards.classList.toggle('long-slide', autoClose && trayState.trayStep === 0)
  trayState.trayStep = Math.max(0, Math.min(2, step))
  if (trayState.trayStep === 2) dismissPicker()
  boards.classList.toggle('switching', animate)
  boards.style.setProperty(
    '--track-height',
    [
      `calc(${MIN_TRACK_HEIGHT}px / max(1,var(--game-scale)))`,
      'var(--normal-track)',
      'calc(100% - var(--tray-height) - var(--panel-base,0px))',
    ][trayState.trayStep],
  )
  panel.inert =
    trayState.trayStep === 2 && byId('raceChat').hidden && !document.body.classList.contains('inHall')
  if (panel.inert) expandChat(false)
  diceTray.setAttribute('aria-valuenow', trayState.trayStep)
  updateTrayLabel()
}
function updateTrayLabel() {
  diceTray.setAttribute(
    'aria-valuetext',
    locale.english
      ? ['Minimum. Swipe down to expand', 'Default. Swipe up or down', 'Maximum. Swipe up to shrink'][
          trayState.trayStep
        ]
      : [
          '경기장 최소화, 아래로 쓸기 가능',
          '기본 높이, 위아래로 쓸기 가능',
          '경기장 최대화, 위로 쓸기 가능',
        ][trayState.trayStep],
  )
}
function enterRaceLayout() {
  if (!document.body.classList.contains('inHall')) return
  if (modal.open && body.querySelector('.theme-grid,.rules-guide')) modal.close()
  boards.classList.remove('switching')
  document.body.classList.remove('inHall')
  panel.setAttribute('aria-label', ui('베팅판'))
  clearChat()
  setTrayStep(1)
  frameTrack()
}
function initLayout() {
  for (const event of ['transitionrun', 'transitionend', 'transitioncancel']) {
    boards.addEventListener(event, (e) => {
      if (e.target !== boards || e.propertyName !== 'grid-template-rows') return
      trayMoving = event === 'transitionrun'
      // Leave the slide on only for the swipe itself. Otherwise every later
      // window resize animates the rows and redraws the track for each frame.
      if (event === 'transitionend') boards.classList.remove('switching')
    })
  }
  for (const target of [byId('raceChat'), byId('chipCounts')]) panelResize.observe(target)
  for (const target of [boards, board, diceTray]) trackResize.observe(target)
  window.addEventListener('resize', syncTrayInput)
  // One completed vertical swipe advances one stop, regardless of its length.
  for (const surface of [board, diceTray]) {
    surface.onpointerdown = (e) => {
      if (diceTray.inert || trayState.swipe || !e.isPrimary || e.button !== 0 || e.target.closest('button'))
        return
      trayState.swipe = { id: e.pointerId, x: e.clientX, y: e.clientY }
      surface.setPointerCapture(e.pointerId)
    }
    surface.onpointercancel = surface.onlostpointercapture = (e) => {
      if (trayState.swipe?.id === e.pointerId) trayState.swipe = null
    }
    surface.onpointerup = (e) => {
      if (trayState.swipe?.id !== e.pointerId) return
      const dx = e.clientX - trayState.swipe.x,
        dy = e.clientY - trayState.swipe.y
      trayState.swipe = null
      if (Math.abs(dy) < 24 || Math.abs(dy) <= Math.abs(dx)) return
      setTrayStep(trayState.trayStep + Math.sign(dy), true)
    }
  }
  diceTray.onkeydown = (e) => {
    if (diceTray.inert || !['ArrowUp', 'ArrowDown'].includes(e.key)) return
    e.preventDefault()
    if (!e.repeat) setTrayStep(trayState.trayStep + (e.key === 'ArrowDown' ? 1 : -1), true)
  }
  setTrayStep(1)
}

export {
  MIN_TRACK_HEIGHT,
  betBoardReadOnly,
  boardFlights,
  boards,
  enterRaceLayout,
  initLayout,
  legacyMinPercent,
  setTrayStep,
  syncTrayInput,
  trayMoving,
  trayState,
  updateTrayLabel,
}
