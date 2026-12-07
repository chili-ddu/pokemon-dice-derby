import { directions } from '../assets/sprites.js'
import { raceClock } from '../game/raceState.js'
import { gameState } from '../game/state.js'
import { H, IN, OUT, PI, ring } from './geometry.ts'
import { idleFrame, introState } from './intro.js'
import { cameraState } from './state.js'
import { map, reduce } from './track.js'

// PMD rows run from down through right, up and left in screen space.
function spriteDirection(tx, ty, previous) {
  const octant = (Math.atan2(tx, ty) * 4) / PI
  // A three-degree margin prevents flickering at an octant boundary.
  if (previous != null && Math.abs(((octant - previous + 20) % 8) - 4) < 0.5 + 3 / 45) return previous
  return (Math.round(octant) + 8) % 8
}
function faceRunner(lane) {
  if (
    !introState.introActive &&
    !raceClock.rollStarted &&
    !reduce.matches &&
    gameState.match.phase === 'running'
  ) {
    idleFrame(lane, performance.now())
    return
  }
  const row = directions[lane.art]?.[lane.dir ?? 2]
  if (!row) return
  const key = lane.art + '-' + lane.dir + '-' + (lane.frame % row.length)
  if (lane.pose !== key) {
    lane.img.src = row[lane.frame % row.length]
    lane.pose = key
  }
}
function miniMap(pts, selection = cameraState.follow) {
  map.setTransform(1, 0, 0, 1, 0, 0)
  map.clearRect(0, 0, 288, 156)
  map.setTransform(1.27, 0, 0, 1.13, 144, 78)
  ring(map, (IN + OUT) / 2)
  map.lineWidth = OUT - IN
  map.strokeStyle = '#ffedb65c'
  map.stroke()
  map.fillStyle = '#fff1b5'
  map.fillRect(H - 1.2, IN - 2, 2.4, OUT - IN + 4)
  for (const focused of [false, true])
    for (let i = 0; i < 9; i++) {
      if (selection.includes(i) !== focused) continue
      const p = pts[i]
      map.beginPath()
      map.arc(p.x, p.y, focused ? 6.2 : 4.7, 0, PI * 2)
      map.fillStyle = focused ? '#ffdb54' : '#fff8e0'
      map.fill()
      map.lineWidth = 1.65
      map.strokeStyle = '#193c2e'
      map.stroke()
    }
}

export { faceRunner, miniMap, spriteDirection }
