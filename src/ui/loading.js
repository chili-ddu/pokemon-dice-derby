import { directions } from '../assets/sprites.js'
import { park } from '../stadium/park.js'
import { animateStrip } from './dom.js'
import { bootScreen, bootTimeout } from './boot.ts'
let revealing = false
async function revealGame() {
  if (revealing) return
  revealing = true
  await park?.loaded
  requestAnimationFrame(() => {
    clearTimeout(bootTimeout)
    document.querySelector('main').inert = false
    document.body.classList.remove('booting')
    bootScreen.getAnimations({ subtree: true }).forEach((animation) => animation.cancel())
    bootScreen.remove()
  })
}
function initLoading() {
  bootScreen.querySelectorAll('.walker').forEach((walker, i) => {
    const frames = directions[[7, 25, 4][i]][2]
    animateStrip(walker, { frames, ticks: frames.map(() => 7) }, i)
  })
}

export { initLoading, revealGame }
