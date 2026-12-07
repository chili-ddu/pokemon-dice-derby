import { introAssets } from '../assets/sprites.js'
import { entrants, teams } from '../data/entrants.js'
import { raceClock } from '../game/raceState.js'
import { gameState } from '../game/state.js'
import { ui } from '../locales/language.js'
import { framing, mapAmount } from './camera.js'
import { PI, screenPoint } from './geometry.ts'
import { currentViewWithMap, drawPositions, fieldCamera, viewCenter } from './renderer.js'
import { formAt, lanes } from './runners.js'
import { miniMap, spriteDirection } from './sprites.js'
import { cameraState, mapState } from './state.js'
import { mapView, oval, reduce, world } from './track.js'
import { energyMark } from '../ui/board.js'
import { board } from '../ui/elements.js'

const caption = board.querySelector('#introCaption')
const introName = board.querySelector('#introName'),
  introTeam = board.querySelector('#introTeam'),
  introBib = board.querySelector('.bib')
const introState = { introActive: false, introFrame: 0, introEpoch: 0, lastPaint: -100, featured: -1 }
const laneTime = 3200,
  introHold = 1780,
  returnTime = 4200
const deck = document.createElement('div'),
  cast = document.createElement('canvas'),
  pen = cast.getContext('2d')
const grid = lanes.map((l) => screenPoint(l.index, 0))
const introDirs = Array(lanes.length).fill(null)
const easeInOut = (u) => {
  const v = Math.max(0, Math.min(1, u))
  return v * v * v * (10 + v * (6 * v - 15))
}
const gridState = { lift: null, waitingFrame: 0, gridStill: false, settling: null }
const quietWindow = 5000,
  idleRate = 0.045
function quietElapsed(now) {
  const left = raceClock.deadline ? raceClock.deadline - now : (raceClock.pausedDelay ?? 0)
  return Math.max(0, quietWindow - left)
}
// Assign each runner a return to its resting pose. Choose the sprite cycle
// closest to each beat instead of stopping by lane number or cutting a blink.
function settleGrid() {
  if (gridState.settling || gridState.gridStill || reduce.matches) return
  const epoch = raceClock.deadline - quietWindow - introState.introEpoch
  const pending = lanes.map(({ art, index }) => {
    const clip = introAssets[art][0],
      single = clip.ticks.length === 1
    const period = single ? Math.PI / 0.0045 : clip.total / idleRate
    const phase = epoch + (single ? index / 0.0045 : index * 163)
    return { index, period, next: period - (phase % period) }
  })
  const stops = []
  for (let i = 0; i < lanes.length; i++) {
    const beat = 200 + i * 400
    let best,
      score = Infinity
    for (const lane of pending) {
      const cycles = Math.max(
        0,
        Math.min(
          Math.floor((3500 - lane.next) / lane.period),
          Math.round((beat - lane.next) / lane.period),
        ),
      )
      const end = lane.next + cycles * lane.period
      const cost = Math.abs(end - beat) + (end < 80 ? 500 : 0)
      if (cost < score) {
        score = cost
        best = { lane, end }
      }
    }
    const { lane, end } = best
    pending.splice(pending.indexOf(lane), 1)
    stops[lane.index] = { end }
  }
  // A late return keeps its full duration, even if its cue was earlier.
  let last = 0
  for (const stop of stops.slice().sort((a, b) => a.end - b.end)) {
    stop.at = Math.max(last + 175, stop.end * 1.04)
    last = stop.at
  }
  gridState.settling = { epoch, stops, last: Math.max(...stops.map((s) => s.at)) }
}
function idleFrame(lane, now) {
  const clip = introAssets[lane.art][0]
  const stop = gridState.settling?.stops[lane.index]
  const elapsed = stop ? quietElapsed(now) : 0
  const held = gridState.gridStill || (stop && elapsed >= stop.at)
  let clock = now - introState.introEpoch,
    amplitude = 1
  if (stop) {
    const t = Math.min(1, elapsed / stop.at)
    const slope = Math.min(1.5, stop.at / stop.end)
    clock = gridState.settling.epoch + stop.end * t * (slope + (1 - slope) * t)
    amplitude = 1 - easeInOut(t)
  }
  let tick = held ? 0 : ((clock + lane.index * 163) * idleRate) % clip.total,
    j = 0
  while (j < clip.ticks.length - 1 && tick >= clip.ticks[j]) tick -= clip.ticks[j++]
  if (clip.ticks.length === 1) {
    const breath = Math.sin(clock * 0.0045 + lane.index)
    lane.img.style.transformOrigin = '50% 100%'
    lane.img.style.transform = held ? '' : 'scaleY(' + (1 + 0.025 * breath * amplitude) + ')'
  }
  const key = 'idle-' + lane.art + '-' + lane.dir + '-' + j
  if (lane.pose !== key) {
    lane.img.src = (clip.rows[lane.dir] || clip.rows[0])[j]
    lane.pose = key
  }
}
function waitOnGrid(now) {
  gridState.waitingFrame = 0
  if (
    gridState.gridStill ||
    introState.introActive ||
    raceClock.rollStarted ||
    reduce.matches ||
    gameState.match.phase !== 'running'
  )
    return
  for (const lane of lanes) idleFrame(lane, now)
  if (gridState.settling && quietElapsed(now) >= gridState.settling.last) {
    gridState.gridStill = true
    return
  }
  gridState.waitingFrame = requestAnimationFrame(waitOnGrid)
}
function stopWaiting() {
  cancelAnimationFrame(gridState.waitingFrame)
  gridState.waitingFrame = 0
  gridState.settling = null
  gridState.gridStill = false
  for (const lane of lanes) lane.img.style.removeProperty('transform')
}
const riseTime = 2750
function setView(value) {
  mapState.mapMove = null
  cameraState.wide = value
  mapView.setAttribute('aria-pressed', String(cameraState.wide))
  mapView.setAttribute(
    'aria-label',
    ui(
      cameraState.wide
        ? introState.introActive
          ? '선수 소개로 돌아가기'
          : '선두권 중계로 돌아가기'
        : '경기장 전체 보기',
    ),
  )
}
function enterIntro() {
  gridState.gridStill = false
  gridState.settling = null
  cancelAnimationFrame(introState.introFrame)
  gridState.lift = null
  introState.introActive = true
  setView(false)
  introDirs.fill(null)
  introState.introEpoch = performance.now()
  introState.featured = -1
  introState.lastPaint = -100
  drawPositions()
  introState.introFrame = requestAnimationFrame(introLoop)
}
function clearDeck() {
  deck.hidden = true
  caption.hidden = true
  introState.featured = -1
}
function leaveIntro() {
  const animate = cameraState.camera && !cameraState.wide && !reduce.matches,
    now = performance.now()
  cancelAnimationFrame(introState.introFrame)
  introState.introActive = false
  caption.hidden = true
  setView(false)
  if (animate) gridState.lift = { start: now, elapsed: now - introState.introEpoch }
  else clearDeck()
  drawPositions()
  if (animate) introState.introFrame = requestAnimationFrame(introLoop)
  stopWaiting()
  waitOnGrid(now)
}
function introLoop(now) {
  if (introState.introActive) {
    if (!cameraState.wide && cameraState.camera && now - introState.lastPaint >= 1000 / 60 - 1) {
      introState.lastPaint = now
      drawIntro(now - introState.introEpoch)
    }
  } else if (gridState.lift) {
    const t = (now - gridState.lift.start) / riseTime
    if (t >= 1) {
      gridState.lift = null
      clearDeck()
      drawPositions()
      return
    }
    drawIntro(gridState.lift.elapsed, Math.max(0, t))
  } else return
  introState.introFrame = requestAnimationFrame(introLoop)
}
function drawIntro(elapsed, rise = 0) {
  elapsed = Math.max(0, elapsed)
  const { width: w, h, compact, closePitch } = cameraState.camera
  const last = lanes.length - 1,
    still = reduce.matches
  const cycle = last * laneTime + (still ? laneTime : introHold + returnTime)
  const phase = elapsed % cycle,
    sequence = Math.min(last, Math.floor(phase / laneTime))
  const local = phase - sequence * laneTime,
    returning = sequence === last
  // Keep the same direction of travel if Start is pressed during either pan.
  const coast = Math.min(1, (rise * riseTime) / 480)
  const panTime = local + (local > introHold ? 240 * coast * (2 - coast) : 0)
  const t = still
    ? 0
    : Math.max(0, Math.min(1, (panTime - introHold) / (returning ? returnTime : laneTime - introHold)))
  // Traverse the staggered starting grid on the way back, easing at both ends.
  const center = returning ? last * (1 - t * t * (3 - 2 * t)) : sequence + easeInOut(t)
  const focus = Math.round(center)
  const i = Math.floor(center),
    a = grid[i],
    b = grid[Math.min(grid.length - 1, i + 1)]
  const mix = (x, y, k) => x + (y - x) * k
  const origin = (key) => mix(a[key], b[key], center - i)
  deck.hidden = false
  if (!gridState.lift && introState.introActive) {
    // Passing runners are not introduced a second time on the way back.
    caption.hidden = returning && focus !== last && focus !== 0
    if (introState.featured !== focus) {
      introState.featured = focus
      const [, color] = entrants[focus],
        team = teams[color]
      introBib.textContent = String(focus + 1)
      introName.textContent = ui(formAt(lanes[focus])[2])
      introTeam.replaceChildren(energyMark(team))
      caption.style.setProperty('--ink', team.ink)
      miniMap(grid, [focus])
    }
  }
  // A projective ground plane and upright sprites share the same staggered start coordinates.
  const overview = gridState.lift ? mapAmount() : 0
  const final = gridState.lift ? currentViewWithMap(overview) : framing(),
    travel = easeInOut(rise),
    tilt = easeInOut(rise / 0.91)
  const settle = easeInOut((rise - 0.39) / 0.5)
  const cy = mix(h * (0.64 + 0.04 * compact), final.cy, travel),
    cx = viewCenter(overview)
  const close = Math.min(cameraState.camera.lensWidth * 0.079, cameraState.camera.refH * 0.096),
    zoom = close * Math.pow(final.z / close, travel)
  const pitch = mix(closePitch, final.pitch, tilt),
    angle = (origin('a') - 1.5 * PI + 0.16) * (1 - easeInOut(rise / 0.94))
  const x = mix(origin('x'), final.x, travel ** 1.2),
    y = mix(origin('y'), final.y, travel ** 1.2)
  // Keep the ground vanishing point above the viewport throughout the crane shot.
  const depth = ((1 - tilt) * zoom * 0.5) / (cameraState.camera.refH * 1.24)
  const introSize =
    Math.min(cameraState.camera.lensWidth * 0.258, cameraState.camera.refH * 0.298) *
    Math.pow(zoom / close, 0.73)
  const { ux, uy, vx, vy, dx, dy } = fieldCamera(x, y, cx, cy, angle, pitch, zoom, depth, grid, introSize)
  // A single opaque shot lasts through the last frame. No second set of runners.
  deck.style.opacity = '1'
  if (cast.width !== oval.width || cast.height !== oval.height) {
    cast.width = oval.width
    cast.height = oval.height
  }
  const c = pen
  c.setTransform(cast.width / w, 0, 0, cast.height / cameraState.camera.surfaceH, 0, 0)
  c.clearRect(0, 0, w, cameraState.camera.renderH)
  c.imageSmoothingEnabled = false
  const actors = grid
    .map((p, ix) => {
      const u = p.x - x,
        v = p.y - y,
        den = 1 + dx * u + dy * v
      const px = (ux * u + uy * v) / den,
        py = (vx * u + vy * v) / den
      // Project the lane tangent through the same perspective transform as the track.
      const tx = Math.cos(p.a),
        ty = -Math.sin(p.a),
        dw = dx * tx + dy * ty
      const dir = spriteDirection(
        ux * tx + uy * ty - px * dw,
        vx * tx + vy * ty - py * dw,
        rise < 0.52 ? introDirs[ix] : null,
      )
      introDirs[ix] = dir
      return { ix, dir, den, sx: cx + px, sy: cy + py }
    })
    .sort((p, q) => p.sy - q.sy)
  for (const { ix, dir, den, sx, sy } of actors) {
    if (
      den <= 0 ||
      sx < -w * 0.5 ||
      sx > w * 1.5 ||
      sy > cameraState.camera.renderH + h * 0.65 ||
      sy < -h * 0.08
    )
      continue
    const clips = introAssets[lanes[ix].art],
      clock = local + rise * riseTime
    const action = ix === focus && local > 270 && clock < 1790 && clips[1]?.feet[dir] && !reduce.matches
    const clip = action ? clips[1] : clips[0]
    const ms = action ? clock - 270 : elapsed + rise * riseTime + ix * 163
    let tick = reduce.matches ? 0 : (ms * (action ? clip.total / 1520 : 0.045)) % clip.total,
      j = 0
    while (j < clip.ticks.length - 1 && tick >= clip.ticks[j]) tick -= clip.ticks[j++]
    if (!clip.image.naturalWidth) continue
    const size = introSize / den
    const { w: fw, h: fh } = clip
    const feet = clip.feet[dir],
      jump = clip.kind === 'Hop' ? Math.max(0, feet[0] - feet[j]) : 0
    let scale = size / Math.max(clips[0].body, 20)
    let left = sx - (fw * scale) / 2,
      top = sy - (feet[0] + fh / 2) * scale + jump * scale * 0.6
    let rw = fw * scale,
      rh = fh * scale
    if (settle && !action) {
      // Project the same tightly cropped idle frame as the race view. Match
      // its bottom-centre anchor, breathing and aspect ratio.
      const [l, t, r, b] = clip.bounds[dir] || clip.bounds[0]
      const breath =
        clip.ticks.length === 1 ? 1 + 0.025 * Math.sin((elapsed + rise * riseTime) * 0.0045 + ix) : 1
      const fit = Math.min((final.size * 1.14) / (r - l), final.size / (b - t))
      const k = zoom / final.z / den
      left = mix(left, sx - ((l + r) * fit * k) / 2, settle)
      top = mix(top, sy + (final.size * 0.14 - b * fit * breath) * k, settle)
      rw = mix(rw, fw * fit * k, settle)
      rh = mix(rh, fh * fit * k * breath, settle)
    }
    const shadow = mix(scale * 8, (final.size * 0.42 * zoom) / final.z / den, settle)
    c.fillStyle = '#56330e66'
    c.beginPath()
    c.ellipse(sx, sy, shadow, shadow * 0.24, 0, 0, 2 * PI)
    c.fill()
    c.drawImage(clip.image, j * fw, dir * fh, fw, fh, left, top, rw, rh)
  }
}
function initIntro() {
  for (const pair of Object.values(introAssets))
    for (const clip of pair) {
      const im = new Image()
      im.src = clip.src
      clip.image = im
    }
  deck.id = 'flyover'
  deck.hidden = true
  deck.setAttribute('aria-hidden', 'true')
  deck.append(world, cast)
  board.querySelector('#raceScene').append(deck)
}

export {
  caption,
  cast,
  clearDeck,
  deck,
  drawIntro,
  easeInOut,
  enterIntro,
  gridState,
  idleFrame,
  initIntro,
  introState,
  leaveIntro,
  pen,
  quietWindow,
  riseTime,
  setView,
  settleGrid,
  stopWaiting,
  waitOnGrid,
}
