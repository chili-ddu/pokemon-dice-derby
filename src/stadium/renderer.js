import { SPRINT_STEP } from '../game/rules.ts'
import { directions } from '../assets/sprites.js'
import { cue, cueRaceAudio, finishInFrame } from '../audio/sound.js'
import { currentView, framing, mapAmount, mixView, photo } from './camera.js'
import { FRONT_METRES, PI, screenPoint } from './geometry.ts'
import {
  cast,
  clearDeck,
  deck,
  drawIntro,
  easeInOut,
  gridState,
  introState,
  pen,
  riseTime,
} from './intro.js'
import { park, turf } from './park.js'
import { progress } from './progress.ts'
import { lanes } from './runners.js'
import { faceRunner, miniMap, spriteDirection } from './sprites.js'
import { cameraState, motion } from './state.js'
import {
  S,
  WX,
  WY,
  ctx,
  leaderMetres,
  oval,
  packMetres,
  reduce,
  refreshDistances,
  runnerMetres,
  runnerPoint,
  visibleLead,
  world,
} from './track.js'
import { MIN_TRACK_HEIGHT } from '../ui/layout.js'

function fieldCamera(x, y, cx, cy, angle, pitch, zoom, depth, points, size, near = angle) {
  const cos = Math.cos(angle),
    sin = Math.sin(angle)
  const ux = cos * zoom,
    uy = -sin * zoom,
    vx = Math.sin(near) * zoom * pitch,
    vy = Math.cos(near) * zoom * pitch
  const dx = -Math.sin(near) * depth,
    dy = -Math.cos(near) * depth,
    ox = WX + x,
    oy = WY + y,
    d = 1 - ox * dx - oy * dy
  const m = [
    (ux + cx * dx) / S,
    (vx + cy * dx) / S,
    0,
    dx / S,
    (uy + cx * dy) / S,
    (vy + cy * dy) / S,
    0,
    dy / S,
    0,
    0,
    1,
    0,
    cx * d - ux * ox - uy * oy,
    cy * d - vx * ox - vy * oy,
    0,
    d,
  ]
  if (!park?.draw(x, y, cx, cy, angle, pitch, zoom, depth, points, size))
    world.style.transform = 'matrix3d(' + m.join(',') + ')'
  return { ux, uy, vx, vy, dx, dy }
}
// Follow the result on the running clock, including pauses and the next throw.
let frontShot = null
const runningArt = new Map()
function passFrame(lane, dir) {
  const rows = directions[lane.art][dir],
    j = lane.frame % rows.length
  const key = lane.art + '-' + dir + '-' + j
  if (!runningArt.has(key)) {
    const image = new Image()
    image.src = rows[j]
    runningArt.set(key, image)
  }
  return runningArt.get(key)
}
function resetFront() {
  if (frontShot?.shown) clearDeck()
  frontShot = null
}
function aimFront(index) {
  if (
    introState.introActive ||
    gridState.lift ||
    progress.sprintTurn !== null ||
    visibleLead() >= SPRINT_STEP
  )
    return
  if (frontShot?.runner === index) return
  const prior = frontShot?.shown ? frontShot.runner : index
  frontShot = {
    runner: index,
    prior,
    at: motion.runMs,
    enter: frontShot?.enter ?? null,
    exit: null,
    shown: frontShot?.shown ?? false,
    dirs: frontShot?.dirs ?? [],
  }
  for (const l of lanes)
    for (let dir = 0; dir < 8; dir++) {
      const frames = directions[l.art][dir]
      for (let frame = 0; frame < frames.length; frame++) passFrame({ art: l.art, frame }, dir)
    }
}
// The manually selected full-course view still uses the entire screen.
function viewCenter(overview) {
  return cameraState.camera.cx + (cameraState.camera.width / 2 - cameraState.camera.cx) * overview
}
function currentViewWithMap(amount) {
  if (amount === 1) return framing(true)
  const view = currentView()
  return amount ? mixView(view, framing(true), amount) : view
}
function drawFront(pts, view, overview) {
  const shot = frontShot
  if (!shot || shot.runner < 0 || leaderMetres() < FRONT_METRES) return false
  shot.enter ??= motion.runMs
  const rise = reduce.matches ? 1 : easeInOut((motion.runMs - shot.enter) / 1550)
  if (visibleLead() >= SPRINT_STEP && shot.exit === null) {
    shot.exit = motion.runMs
    shot.exitWeight = rise
  }
  const weight =
    (1 - overview) *
    (shot.exit === null ? rise : shot.exitWeight * (1 - easeInOut((motion.runMs - shot.exit) / 1450)))
  if (shot.exit !== null && (reduce.matches || motion.runMs - shot.exit >= 1450)) {
    resetFront()
    return false
  }
  if (!weight) {
    if (shot.shown) {
      clearDeck()
      shot.shown = false
    }
    return false
  }
  const { runner, prior } = shot,
    { width: w, h, compact, closePitch } = cameraState.camera
  const a = pts[prior],
    b = pts[runner]
  const span = Math.hypot(a.x - b.x, a.y - b.y)
  const k = reduce.matches ? 1 : easeInOut((motion.runMs - shot.at) / Math.min(1040, 450 + span * 16))
  const blend = (x, y) => x + (y - x) * k
  // Travel on the curve instead of cutting across the grass between distant lanes.
  const d = packMetres()
  const distance = (i) => runnerMetres(lanes[i], d)
  const station = blend(distance(prior), distance(runner))
  const from = screenPoint(prior, station),
    to = screenPoint(runner, station)
  // Move the lens and the track together. Keep the subject's screen offset
  // shrinking as the lens closes in, even when the two scales are far apart.
  // Keep one lens for every divider position, with headroom at the minimum height.
  const close = Math.min(
    0.9 * Math.min(cameraState.camera.lensWidth * 0.084, cameraState.camera.refH * 0.097),
    (MIN_TRACK_HEIGHT - 20) / 2.42,
  )
  const zoom = view.z * (close / view.z) ** weight
  const aim = 1 - ((1 - weight) * view.z) / zoom
  const x = view.x + (blend(from.x, to.x) - view.x) * aim
  const y = view.y + (blend(from.y, to.y) - view.y) * aim
  const tangent = (blend(from.a, to.a) - 1.5 * PI) * weight
  const pitch = view.pitch + (closePitch - view.pitch) * weight,
    cx = viewCenter(overview)
  const closeSize = close * 2.42
  const focusY = Math.max(h * (0.63 + 0.07 * compact), closeSize * 0.93 + 13)
  const cy = view.cy + (focusY - view.cy) * weight
  const depth = (weight * zoom * 0.47) / (cameraState.camera.refH * 1.9)
  const actorSize = view.size + (closeSize - view.size) * weight
  shot.shown = true
  deck.hidden = false
  deck.style.opacity = '1'
  const { ux, uy, vx, vy, dx, dy } = fieldCamera(x, y, cx, cy, tangent, pitch, zoom, depth, pts, actorSize)
  const c = pen
  if (cast.width !== oval.width || cast.height !== oval.height) {
    cast.width = oval.width
    cast.height = oval.height
  }
  c.setTransform(cast.width / w, 0, 0, cast.height / cameraState.camera.surfaceH, 0, 0)
  c.clearRect(0, 0, w, cameraState.camera.renderH)
  c.imageSmoothingEnabled = false
  const actors = []
  for (const l of lanes) {
    const i = l.index,
      p = pts[i],
      u = p.x - x,
      v = p.y - y,
      den = 1 + dx * u + dy * v
    if (den < 0.38) continue
    const px = (ux * u + uy * v) / den,
      py = (vx * u + vy * v) / den
    const sx = cx + px,
      sy = cy + py
    const tx = Math.cos(p.a),
      ty = -Math.sin(p.a)
    const dw = dx * tx + dy * ty
    const dir = spriteDirection(
      ux * tx + uy * ty - px * dw,
      vx * tx + vy * ty - py * dw,
      shot.dirs[i] ?? l.dir,
    )
    l.dir = shot.dirs[i] = dir
    const size = actorSize / den
    if (sx < -size || sx > w + size || sy < 0 || sy > cameraState.camera.renderH + size) continue
    actors.push({ l, sx, sy, dir, size })
  }
  for (const { l, sx, sy, dir, size } of actors.sort((a, b) => a.sy - b.sy)) {
    const img = passFrame(l, dir)
    if (!img.naturalWidth) continue
    const scale = Math.min(size / img.naturalHeight, (size * (1.14 + 0.02 * weight)) / img.naturalWidth)
    const sw = Math.round(img.naturalWidth * scale),
      sh = Math.round(img.naturalHeight * scale)
    c.fillStyle = '#51290d6b'
    c.beginPath()
    c.ellipse(sx, sy, size * 0.39, size * 0.081, 0, 0, 2 * PI)
    c.fill()
    const top = sy - sh + size * 0.14 * (1 - weight) + sh * 0.07 * weight
    c.drawImage(img, Math.round(sx - sw / 2), Math.round(top), sw, sh)
  }
  return true
}
function drawPositions() {
  if (!cameraState.camera) return
  if (introState.introActive && !cameraState.wide) {
    drawIntro(performance.now() - introState.introEpoch)
    return
  }
  if (introState.introActive) clearDeck()
  if (gridState.lift)
    drawIntro(gridState.lift.elapsed, Math.max(0, (performance.now() - gridState.lift.start) / riseTime))
  const overview = mapAmount(),
    view = currentViewWithMap(overview)
  const { width: w, h } = cameraState.camera,
    { x, y, z, cy, pitch, size: base } = view
  const pts = lanes.map(runnerPoint)
  refreshDistances()
  if (drawFront(pts, view, overview)) {
    miniMap(pts, frontShot.runner >= 0 ? [frontShot.runner] : cameraState.follow)
    return
  }
  // Use the automatic broadcast shot even when the viewer opens the full map.
  if (cue?.name === 'race' && progress.sprintTurn !== null) {
    const shot = overview ? currentView() : view
    if (finishInFrame(shot)) cueRaceAudio('finish')
  }
  const cx = viewCenter(overview)
  const X = (v) => cx + (v - x) * z,
    Y = (v) => cy + (v - y) * pitch * z
  if (!gridState.lift && !park?.draw(x, y, cx, cy, 0, pitch, z, 0, pts, base)) {
    // A tall overview can extend beyond the cached ground plane.
    if (turf && (X(-WX) > 0 || X(WX) < w || Y(-WY) > 0 || Y(WY) < cameraState.camera.renderH)) {
      const grass = ctx.createPattern(turf, 'repeat')
      grass.setTransform(new DOMMatrix([z / S, 0, 0, (pitch * z) / S, X(0), Y(0)]))
      ctx.fillStyle = grass
    } else ctx.fillStyle = '#78ac50'
    ctx.fillRect(0, 0, w, cameraState.camera.renderH)
    ctx.drawImage(world, X(-WX), Y(-WY), WX * 2 * z, WY * 2 * pitch * z)
  }
  // Keep each sprite on its lane. Depth order alone determines overlap.
  for (const l of lanes) {
    const p = pts[l.index],
      sx = X(p.x),
      sy = Y(p.y)
    l.dir = spriteDirection(Math.cos(p.a), -pitch * Math.sin(p.a), progress.visualTurn > 0 ? l.dir : null)
    faceRunner(l)
    const size = base
    for (const el of [l.shadow, l.token]) {
      el.style.display =
        sy < 0 || sx < -size || sx > w + size || sy > cameraState.camera.renderH + size ? 'none' : ''
      el.style.left = sx + 'px'
      el.style.top = sy + 'px'
      el.style.setProperty('--size', size + 'px')
      el.style.zIndex = el === l.shadow ? 1 : Math.max(2, Math.round(sy) + 3)
    }
  }
  miniMap(pts, photo ? [photo.index] : cameraState.follow)
}

export { aimFront, currentViewWithMap, drawPositions, fieldCamera, resetFront, viewCenter }
