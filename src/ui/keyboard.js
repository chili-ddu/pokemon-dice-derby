import { reduce } from '../stadium/track.js'
import { android, originalChatInput } from './editor.js'
import { board, byId } from './elements.js'
import { MIN_TRACK_HEIGHT, boards } from './layout.js'
import { fitGame, viewport } from './viewport.js'

const raceChat = byId('raceChat'),
  chatInput = byId('chatInput'),
  chatFeed = byId('chatFeed')
const chatSend = raceChat.querySelector('button[type=submit]')
// Android Chrome can report the navigation inset as the keyboard's top
// in overlay mode. Keep resizes-visual there and use the visible viewport.
const chatKeyboard = android ? null : navigator.virtualKeyboard,
  chatWindow = window.visualViewport
// iPhone Chrome may float its AutoFill buttons above even a plaintext editor.
// Installed apps do not have Chrome's toolbar.
const installedGame = () =>
  navigator.standalone === true || matchMedia('(display-mode: standalone)').matches
const iphoneChrome = /CriOS\//.test(navigator.userAgent) && /iPhone|iPod/.test(navigator.userAgent)
const nativeAccessory = chatInput === originalChatInput && /iPhone|iPod/.test(navigator.userAgent)
// Safari's compact address pill straddles the lower edge of the visual viewport.
const compactAddress =
  /iPhone|iPod/.test(navigator.userAgent) && /Version\/26\..*Safari\//.test(navigator.userAgent)
function positionComposer() {
  if (!viewport.chatViewport) return
  const rect = raceChat.getBoundingClientRect()
  const kb = chatKeyboard?.boundingRect
  const visibleHeight = chatWindow?.height ?? innerHeight
  const visibleTop = chatWindow?.offsetTop ?? 0
  const overlay = kb?.height > 0 && kb.left < rect.right && kb.right > rect.left
  // Without keyboard geometry, ignore small viewport changes from the browser toolbar.
  const keyboardOpen =
    overlay || (viewport.chatViewport.height - visibleHeight > 80 && (chatWindow?.scale ?? 1) <= 1.01)
  // Temporarily fill all space above the keyboard without changing the swipe step.
  // The distance from the track edge to the input bottom includes tray height,
  // theme-specific margins and borders, and is invariant as the first row shrinks.
  const bottom = overlay
    ? Math.min(visibleHeight, kb.top - visibleTop)
    : visibleHeight - viewport.chatViewport.accessory
  // Safari can return unzoomed DOMRects. Convert the measured tray and
  // composer to the same coordinate space as the visible viewport.
  const track = board.getBoundingClientRect(),
    bounds = boards.getBoundingClientRect()
  const rectScale = document.documentElement.clientWidth / bounds.width
  const available = bottom - (rect.bottom - track.bottom) * rectScale
  const minimum = MIN_TRACK_HEIGHT * Math.min(1, viewport.gameScale)
  const adjusting = keyboardOpen && !viewport.chatViewport.restoring
  // Shrink both columns together while leaving their shared chat row intact.
  const space =
    viewport.splitView && adjusting
      ? Math.max(0, bounds.height * rectScale - bottom) / viewport.gameScale
      : 0
  boards.classList.toggle('short-chat', space > 0 && bottom / viewport.gameScale < 255)
  if (space !== viewport.chatViewport.space) {
    viewport.chatViewport.space = space
    boards.style.setProperty('--keyboard-space', space + 'px')
  }
  const trackHeight =
    !viewport.splitView && adjusting ? Math.max(minimum, Math.floor(available)) / viewport.gameScale : null
  if (viewport.chatViewport.closing && !keyboardOpen) restoreComposer()
  if (trackHeight !== viewport.chatViewport.trackHeight) {
    viewport.chatViewport.trackHeight = trackHeight
    if (trackHeight === null) boards.style.removeProperty('--chat-track-height')
    else boards.style.setProperty('--chat-track-height', trackHeight + 'px')
  }
  // iOS can report the same pan in both scrollY and offsetTop. Measure the
  // untransformed page once so an already stationary app stays at the top.
  const browserPan = Math.max(
    0,
    viewport.chatViewport.pinned
      ? -document.body.getBoundingClientRect().top
      : (chatWindow?.pageTop ?? window.scrollY),
  )
  // On short landscape screens, slide the excess out with the tray. Keep
  // native browser scroll compensation independent of that animation.
  const crop = trackHeight === null ? 0 : Math.min(0, available - minimum) / viewport.gameScale
  if (crop !== viewport.chatViewport.crop) {
    viewport.chatViewport.crop = crop
    document.documentElement.style.setProperty('--chat-crop', crop + 'px')
  }
  const pan = (browserPan * rectScale) / viewport.gameScale
  if (pan !== viewport.chatViewport.pan) {
    viewport.chatViewport.pan = pan
    document.documentElement.style.setProperty('--chat-pan', pan + 'px')
  }
}
const composerLayout = new ResizeObserver(positionComposer)
function restoreComposer() {
  if (!viewport.chatViewport?.closing || viewport.chatViewport.restoring) return
  viewport.chatViewport.restoring = true
  clearTimeout(viewport.chatViewport.cleanup)
  viewport.chatViewport.trackHeight = null
  viewport.chatViewport.crop = viewport.chatViewport.space = 0
  boards.classList.remove('short-chat')
  boards.style.removeProperty('--keyboard-space')
  document.documentElement.style.removeProperty('--chat-crop')
  boards.style.removeProperty('--chat-track-height')
  // An unchanged grid or reduced motion may not emit transitionend.
  viewport.chatViewport.cleanup = setTimeout(finishComposer, reduce.matches ? 0 : 420)
}
function finishComposer() {
  if (!viewport.chatViewport?.restoring) return
  clearTimeout(viewport.chatViewport.cleanup)
  composerLayout.disconnect()
  if (chatKeyboard) chatKeyboard.overlaysContent = viewport.chatViewport.overlay
  viewport.chatViewport = null
  boards.classList.remove('short-chat')
  boards.style.removeProperty('--keyboard-space')
  boards.style.removeProperty('--chat-track-height')
  document.documentElement.classList.remove('typing-chat', 'pinned-chat')
  document.documentElement.style.removeProperty('--chat-pan')
  fitGame()
}
// Dismiss on user gestures, not viewport scrolls caused by the keyboard itself.
// Let a button receive its click before restoring the full-height layout.
function dismissChatKeyboard(e) {
  if (document.activeElement !== chatInput || raceChat.contains(e.target)) return
  if (e.type === 'pointerdown' && e.target.closest('button:enabled')) return
  chatInput.blur()
}

export {
  chatFeed,
  chatInput,
  chatKeyboard,
  chatSend,
  chatWindow,
  compactAddress,
  composerLayout,
  dismissChatKeyboard,
  finishComposer,
  installedGame,
  iphoneChrome,
  nativeAccessory,
  positionComposer,
  raceChat,
  restoreComposer,
}
