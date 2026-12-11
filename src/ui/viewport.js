// Scale controls with width, reserving vertical room for bets on short screens.
const minGameWidth = 320
document.documentElement.style.setProperty('--min-game-width', minGameWidth + 'px')
// resizing stays true while a window drag waits for its scale to settle.
const viewport = { gameScale: 1, chatViewport: null, splitView: false, resizing: false }
const root = document.documentElement
// Both properties sit on the root, so every write restyles the whole page.
// Write them only when they change, and let the scale wait for a window drag to settle.
const settleMs = 150
let settleTimer = 0,
  landscape = null
function setRootProperty(name, value) {
  if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value)
}
function fitGame(settle = false) {
  // Below the minimum layout width, fit the whole board without losing the outer columns.
  const width = document.documentElement.clientWidth
  if (viewport.chatViewport) {
    if (width === viewport.chatViewport.width) return
    // Rebase on rotation or a change in foldable screen width.
    viewport.chatViewport.width = width
    viewport.chatViewport.height = innerHeight
  }
  // Use the unfolded window, not the temporary area above the keyboard.
  const splitView =
    (width >= 2 * minGameWidth && width >= innerHeight * 0.8) || (width >= 560 && width > innerHeight)
  const paneWidth = splitView ? width / 2 : width
  const widthScale = paneWidth < minGameWidth ? paneWidth / minGameWidth : Math.max(1, paneWidth / 390)
  const heightLimit = Math.min(Math.max(0.7, innerHeight / 500), Math.max(1.12, innerHeight / 680))
  const gameScale = CSS.supports('zoom', '2')
    ? Math.min(widthScale, splitView ? Math.max(1, heightLimit) : heightLimit)
    : 1
  // A zoomed WebKit body already scales viewport units. Use explicit screen
  // pixels so the grid divides by gameScale only once, including on iPad.
  // The page height follows this at once. Dividing by the previous scale and
  // zooming by it still fills the window while the new scale waits.
  // Compare with the inline value: the chat composer also writes --chat-screen.
  setRootProperty('--chat-screen', innerHeight + 'px')
  clearTimeout(settleTimer)
  // A layout switch, rotation or keyboard rebase applies at once. Ordinary
  // resizes keep the previous scale until the window stops changing.
  const turned = landscape !== null && landscape !== width > innerHeight
  if (settle && !turned && splitView === viewport.splitView && !viewport.chatViewport) {
    viewport.resizing = true
    settleTimer = setTimeout(fitGame, settleMs)
    return
  }
  viewport.resizing = false
  landscape = width > innerHeight
  viewport.splitView = splitView
  if (root.classList.contains('split') !== splitView) root.classList.toggle('split', splitView)
  viewport.gameScale = gameScale
  setRootProperty('--game-scale', String(gameScale))
}
fitGame()
window.addEventListener('resize', () => fitGame(true))

export { fitGame, settleMs, viewport }
