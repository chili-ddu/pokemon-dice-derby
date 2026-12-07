import { DicePhysics } from '../vendor/dice-physics.js'
import { gameState } from '../game/state.js'
import { element } from '../ui/dom.js'

const dots = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]]
function showDie(el, value) {
  el.replaceChildren(
    ...dots[value].map((pos) => {
      const pip = document.createElement('i')
      pip.style.left = 24 + 26 * (pos % 3) + '%'
      pip.style.top = 24 + 26 * Math.floor(pos / 3) + '%'
      return pip
    }),
  )
}
const diceTray = document.querySelector('#diceTray'),
  throwLayer = diceTray.querySelector('.throw-layer')
const sides = [
  'rotateY(0deg)',
  'rotateX(90deg)',
  'rotateY(90deg)',
  'rotateY(-90deg)',
  'rotateX(-90deg)',
  'rotateY(180deg)',
]
let trayRest
function showCast() {
  const cast = element('div', undefined, 'cast'),
    shadow = element('span', undefined, 'die-shadow')
  const lift = element('div', undefined, 'lift'),
    cube = element('div', undefined, 'cube')
  sides.forEach((rotation, index) => {
    const face = element('span', undefined, 'face')
    face.style.setProperty('--side', rotation)
    showDie(face, index + 1)
    cube.append(face)
  })
  lift.append(cube)
  cast.append(shadow, lift)
  return { cast, shadow, lift, cube }
}
function drawDice(paths, duration) {
  const parts = paths.map(showCast)
  throwLayer.replaceChildren(...parts.map((p) => p.cast))
  trayRest = paths.map((path) => path.at(-1))
  paths.forEach((path, i) => {
    const { cast, shadow, lift, cube } = parts[i]
    const position = [],
      altitude = [],
      orientation = [],
      shade = [],
      light = sides.map(() => [])
    for (const d of duration ? path : [path.at(-1)]) {
      const depth = d.y / DicePhysics.depth,
        scale = (336 + 28 * depth) / 360
      const x = 195 + (d.x - DicePhysics.width / 2) * 27 * scale,
        y = 28 + 85 * depth
      // Rotate the CSS cube by the simulated orientation, then tilt the camera.
      const m = DicePhysics.matrix(d.q)
      const matrix = [m[0], m[3], m[6], 0, m[1], m[4], m[7], 0, m[2], m[5], m[8], 0, 0, 0, 0, 1]
      const dot = (j) => 0.18 * m[j] + 0.12 * m[j + 3] + 0.976 * m[j + 6]
      ;[dot(2), -dot(1), dot(0), -dot(0), dot(1), -dot(2)].forEach((n, j) => {
        light[j].push({ filter: 'brightness(' + (0.77 + 0.27 * Math.max(0, n)) + ')' })
      })
      position.push({
        left: (x / 390) * 100 + '%',
        top: (y / 126) * 100 + '%',
        transform: 'scale(' + scale + ')',
        zIndex: Math.round(100 * (d.y * 0.47 + d.z * 0.883)),
      })
      altitude.push({ transform: 'translateY(' + -47 * d.z + '%)' })
      orientation.push({ transform: 'rotateX(28deg) matrix3d(' + matrix.join(',') + ')' })
      const gap = Math.max(0, d.z - 0.5)
      shade.push({ transform: 'scale(' + (1 + gap * 0.35) + ')', opacity: 1 / (1 + gap * 1.6) })
    }
    for (const [el, keys] of [
      [cast, position],
      [shadow, shade],
      [lift, altitude],
      [cube, orientation],
      ...light.map((keys, i) => [cube.children[i], keys]),
    ]) {
      Object.assign(el.style, keys.at(-1))
      if (duration) el.animate(keys, { duration, easing: 'linear' })
    }
  })
}
const trayMotion = diceTray.querySelector('.tray-motion')
function shakeTray({ motion, shakeMs }) {
  const keys = motion.map(({ x, y, z, turn, power }) => ({
    transform:
      'translate(' +
      ((x * 27) / 390) * 100 +
      '%,' +
      (((y - z) * 27) / 126) * 100 +
      '%) rotate(' +
      turn +
      'deg) scale(' +
      (1 - 0.035 * power) +
      ')',
  }))
  trayMotion.animate(keys, { duration: shakeMs, easing: 'linear' })
}
function resetDice() {
  for (const animation of trayMotion.getAnimations()) animation.cancel()
  const dice = DicePhysics.initial()
  if (gameState.match.round === 1) {
    // Invert drawDice's projection so the first throw starts at the lobby
    // anchors (22% and 78% across the tray, 76% down) on every screen.
    const depth = (126 * 0.76 - 28) / 85,
      scale = (336 + 28 * depth) / 360
    dice.forEach((die, i) => {
      die.x = DicePhysics.width / 2 + ((i ? 1 : -1) * 390 * 0.28) / (27 * scale)
      die.y = depth * DicePhysics.depth
    })
  }
  drawDice(
    dice.map((d) => [d]),
    0,
  )
}

export { diceTray, drawDice, resetDice, shakeTray, trayMotion, trayRest }
