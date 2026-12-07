// Scale controls with width, reserving vertical room for bets on short screens.
const minGameWidth = 320
document.documentElement.style.setProperty('--min-game-width', minGameWidth + 'px')
const viewport = { gameScale: 1, chatViewport: null, splitView: false }
function fitGame() {
  // Below the minimum layout width, fit the whole board without losing the outer columns.
  const width = document.documentElement.clientWidth
  if (viewport.chatViewport) {
    if (width === viewport.chatViewport.width) return
    // Rebase on rotation or a change in foldable screen width.
    viewport.chatViewport.width = width
    viewport.chatViewport.height = innerHeight
  }
  // A zoomed WebKit body already scales viewport units. Use explicit screen
  // pixels so the grid divides by gameScale only once, including on iPad.
  document.documentElement.style.setProperty('--chat-screen', innerHeight + 'px')
  // Use the unfolded window, not the temporary area above the keyboard.
  viewport.splitView =
    (width >= 2 * minGameWidth && width >= innerHeight * 0.8) || (width >= 560 && width > innerHeight)
  document.documentElement.classList.toggle('split', viewport.splitView)
  const paneWidth = viewport.splitView ? width / 2 : width
  const widthScale = paneWidth < minGameWidth ? paneWidth / minGameWidth : Math.max(1, paneWidth / 390)
  const heightLimit = Math.min(Math.max(0.7, innerHeight / 500), Math.max(1.12, innerHeight / 680))
  viewport.gameScale = CSS.supports('zoom', '2')
    ? Math.min(widthScale, viewport.splitView ? Math.max(1, heightLimit) : heightLimit)
    : 1
  document.documentElement.style.setProperty('--game-scale', viewport.gameScale)
}
fitGame()
window.addEventListener('resize', fitGame)

export { fitGame, viewport }
