import { LOCK_STEP, PHOTO_MS as photoDuration, SPRINT_METRES, SPRINT_STEP, metresAt } from '../game/rules.ts'
import { diceTray } from '../dice/tray.js'
import { H, IN, OUT, PI, STRAIGHT_START } from './geometry.ts'
import { easeInOut, introState, setView } from './intro.js'
import { progress } from './progress.ts'
import { drawPositions } from './renderer.js'
import { lanes } from './runners.js'
import { cameraState, mapState, motion } from './state.js'
import {
  ctx,
  mapHud,
  mapView,
  oval,
  packMetres,
  reduce,
  runnerMetres,
  runnerPoint,
  visibleLead,
} from './track.js'
import { board } from '../ui/elements.js'
import { MIN_TRACK_HEIGHT, boards } from '../ui/layout.js'
import { viewport } from '../ui/viewport.js'

function sprinters(steps) {
  const common = packMetres()
  return lanes.filter((l) => common + metresAt(steps[l.index]) >= SPRINT_METRES).map((l) => l.index)
}
function frameTrack() {
  const { width, height, left } = board.getBoundingClientRect()
  if (!width || !height) return
  // Follow the actual grid row, including every intermediate frame of a button move.
  // Fit the shot to the phone frame. Extra pixels extend the view on both sides.
  const { width: surfaceW, height: surfaceH } = boards.getBoundingClientRect()
  // The original half-screen lens stays constant when the market gives up extra width.
  const split = viewport.splitView && !document.body.classList.contains('atHome')
  const lensWidth = Math.min(split ? surfaceW / 2 : width, 390)
  const trayDepth = diceTray.getBoundingClientRect().height
  if (!surfaceH) return
  // The map and sign (51 + 32px) sit beside the two buttons (37 + 8 + 37px).
  const hudHeight = (height - trayDepth * 0.042 - 3) / viewport.gameScale - 8
  const mapFit = Math.max(0, Math.min(1, hudHeight / 83))
  // Follow the slide between --normal-track and the minimum height.
  // Reserve the profile's distance badge even before the first roll.
  const minHeight = MIN_TRACK_HEIGHT * Math.min(1, viewport.gameScale)
  const normalHeight = Math.min(
    254,
    Math.max(137 * viewport.gameScale, surfaceH - trayDepth - 210 * viewport.gameScale),
  )
  const lobby = document.body.classList.contains('inHall')
  const tuck = easeInOut((normalHeight - height) / Math.max(1, normalHeight - minHeight))
  let cx = width / 2
  if (tuck && !lobby) {
    const leftEdge = 65 * viewport.gameScale
    const rightEdge =
      mapHud.getBoundingClientRect().right - left - mapHud.offsetWidth * viewport.gameScale * mapFit
    cx += ((leftEdge + rightEdge) / 2 - cx) * tuck
  }
  mapHud.style.setProperty('--map-fit', String(mapFit))
  const space = Math.max(1, surfaceH - Math.min(126, trayDepth))
  const preset = Math.ceil(Math.min(42, (100 * Math.max(138, lensWidth * 0.45)) / space))
  const bottom = (space * preset) / 100
  const expansion = Math.max(0, Math.min(1, (height - bottom) / Math.max(1, space - bottom)))
  const below = Math.min(1, height / bottom)
  const pitch = Math.sin(((23 * below + 67 * expansion) * PI) / 180)
  const lobbyRise = Math.max(0, (height - normalHeight) / Math.max(1, space - normalHeight))
  const closePitch = lobby
    ? 0.5 - 0.18 * tuck + 0.26 * lobbyRise
    : Math.sin(((18 * below + 35 * expansion) * PI) / 180)
  // Use the default split as a fixed lens reference. Only the ground tilts
  // when the divider moves. Keep sprite scale and perspective independent of it.
  const refH = lobby ? normalHeight : space * 0.54
  const refPitch = Math.sin(((23 + (67 * (54 - preset)) / (100 - preset)) * PI) / 180)
  const compact = Math.max(0, Math.min(1, (lensWidth * 0.7 - height) / (lensWidth * 0.25)))
  const low = height < lensWidth * 0.49
  board.classList.toggle('low', low)
  board.classList.toggle('compact', height < lensWidth * 0.82)
  const h = height,
    dpr = Math.min(devicePixelRatio || 1, 2.5)
  // Extend only the drawing surface. Every camera calculation still uses h.
  const renderH = h + trayDepth
  board.style.setProperty('--tray-depth', trayDepth + 'px')
  const pixelWidth = Math.round(width * dpr),
    pixelHeight = Math.round(surfaceH * dpr)
  if (oval.width !== pixelWidth) oval.width = pixelWidth
  if (oval.height !== pixelHeight) oval.height = pixelHeight
  board.style.setProperty('--surface-height', surfaceH + 'px')
  ctx.setTransform(oval.width / width, 0, 0, oval.height / surfaceH, 0, 0)
  if (cameraState.pan && cameraState.camera) {
    // Reframe the outgoing shot as well when the divider moves during a pan.
    cameraState.pan.prior.cy *= h / cameraState.camera.h
    cameraState.pan.prior.pitch *= pitch / cameraState.camera.pitch
  }
  cameraState.camera = {
    width,
    cx,
    lensWidth,
    h,
    renderH,
    surfaceH,
    pitch,
    closePitch,
    compact,
    refH,
    refPitch,
  }
  drawPositions()
}
// Fade the opening composition into the normal leader camera as the first runner moves.
function openingWeight(whole) {
  return whole ? 0 : Math.max(0, 1 - Math.max(...lanes.map((l) => l.visibleSteps)) * 2)
}
// The HUD shifts the centre of a short view. Limit that pan at the edges
// instead of shrinking the runners when the tray moves.
function fitGroup(view, left, right) {
  const { cx, width } = cameraState.camera
  if (cx === width / 2) return view
  const margin = view.size * 0.58 + 3
  const min = right - (width - cx - margin) / view.z
  const max = left + (cx - margin) / view.z
  return { ...view, x: Math.max(min, Math.min(max, view.x)) }
}
// Fit the complete home straight group, with room for all nine lanes.
function frameStraight(pts, ids) {
  const { lensWidth: w, h, pitch, compact, refH } = cameraState.camera
  const common = packMetres()
  const xs = pts.map((p) => p.x)
  const left = Math.min(...xs),
    right = Math.max(...xs)
  const dy = OUT - IN
  let x0 = left,
    x1 = right,
    count = ids.length
  // Ease out from the nearest edge just before a new runner crosses.
  for (const l of lanes) {
    if (ids.includes(l.index)) continue
    const t = easeInOut((runnerMetres(l, common) - STRAIGHT_START + 6) / 6)
    if (!t) continue
    count += t
    const p = runnerPoint(l)
    x0 = Math.min(x0, left + (p.x - left) * t)
    x1 = Math.max(x1, right + (p.x - right) * t)
  }
  const dx = x1 - x0
  // Leave space ahead of the leader. Reserve the trailing sprite's
  // half-width (0.6 × 3.8 track units) and an 8 px gutter on the left.
  const leadRoom = Math.min(w * 0.095, (dx * w) / 96)
  const z = Math.min(w / 24, (w - 2 * (leadRoom + 8)) / (dx + 2 * 0.6 * 3.8))
  const x = (x0 + x1) / 2 + leadRoom / z
  const pad = Math.min(h * 0.06, 10 - 4 * compact),
    edge = Math.min(h * 0.52, 100 - 18 * compact)
  const trackHeight = Math.min((h - edge - 2 * pad) * 0.87, dy * z * pitch)
  const tilt = trackHeight / (dy * z)
  const rowFit = (refH - 120) / (1 + 0.81 * (count - 1))
  const size = Math.min(z * 3.8, w * 0.16, Math.max(18, rowFit))
  const cy = Math.min(h - trackHeight / 2 - Math.min(3, h * 0.05), (h + 100) / 2)
  return fitGroup({ x, y: (IN + OUT) / 2, z, size, pitch: tilt, cy }, x0, x1)
}
// Hold the stripe at 80% until the winner crosses, then follow the winner.
const tapeX = 0.8
let finishLens = null,
  photo = null,
  photoFrame = 0
function finishView() {
  const { lensWidth: w, width, cx, h, pitch, compact } = cameraState.camera
  // Keep the incoming lens and sprite size through the entire pan and any tray swipe.
  // A tight pack may need a wider stretch of track to fit the leader and stripe together.
  const size = finishLens.size * w
  const z = Math.min(finishLens.zoom * w, (w * tapeX - size * 0.6 - 8) / finishLens.distance)
  const edge = Math.min(h * 0.45, 66 - 20 * compact),
    pad = Math.min(h * 0.07, 12 - 5 * compact)
  const vertical = Math.min(pitch * z, (h - edge - 2 * pad) / (OUT - IN + 2))
  return {
    x: H - ((tapeX - 0.5) * w + width / 2 - cx) / z,
    y: (IN + OUT) / 2,
    z,
    size,
    pitch: vertical / z,
    cy: (h + edge) / 2 + Math.min(size * 0.24, pad),
  }
}
// Bias an off-centre leader slightly. Keep the second-last runner in shot
// and allow only the trailing edge of the last runner to leave the frame.
function sprintBias(view, xs) {
  const positions = xs.slice().sort((a, b) => a - b)
  const { lensWidth: w } = cameraState.camera,
    { x, z, size } = view
  const screen = (u) => w * 0.5 + (u - x) * z
  const lead = screen(positions.at(-1))
  const room = Math.min(screen(positions[0]) - 0.3 * size, screen(positions[1]) - 0.58 * size - 3)
  const shift = Math.max(0, Math.min(w * 0.055, (lead - w * 0.56) * 0.18, room))
  return { ...view, x: x + shift / z }
}
function framing(whole = cameraState.wide) {
  if (!whole && cameraState.label === '결승선' && finishLens) return finishView()
  const { h, pitch, compact, refH, refPitch } = cameraState.camera
  const w = cameraState.camera.lensWidth
  const ids = cameraState.follow.length ? cameraState.follow : lanes.map((l) => l.index)
  const pts = ids.map((i) => runnerPoint(lanes[i]))
  const xs = pts.map((p) => p.x),
    ys = pts.map((p) => p.y)
  if (!whole && cameraState.label === '직선 구간') return frameStraight(pts, ids)
  const top = Math.min(h * 0.44, 64 + 6 * compact),
    space = h - top - Math.min(5, h * 0.05)
  const x0 = whole ? -H - OUT : Math.min(...xs),
    x1 = whole ? H + OUT : Math.max(...xs)
  const y0 = whole ? -OUT : Math.min(...ys),
    y1 = whole ? OUT : Math.max(...ys)
  const opening = openingWeight(whole)
  const inset = whole ? 6 : 18,
    span = y1 - y0 + 11
  const zoom = Math.min(
    (w - (whole ? 14 : 31)) / (x1 - x0 + 10 - 5 * opening),
    Math.max(1, refH - 69 - inset) / (span * refPitch),
    w / 34,
  )
  const tilt = Math.min(pitch, Math.max(1, space - inset) / (span * zoom))
  const size = Math.min(39, Math.max(18, (4.4 + 1.05 * opening) * zoom))
  const view = {
    pitch: tilt,
    size,
    x: (x1 + x0) * 0.5,
    y: (y0 + y1) * 0.5,
    z: zoom,
    cy: top + space * (whole ? 0.51 : 0.54 - 0.035 * opening),
  }
  if (whole) return view
  return fitGroup(visibleLead() >= SPRINT_STEP ? sprintBias(view, xs) : view, x0, x1)
}
// Blend in screen space so a runner never swings out of frame as the zoom changes.
function mixView(a, b, t) {
  const mix = (v, u) => v + (u - v) * t
  const z = mix(a.z, b.z),
    vertical = mix(a.pitch * a.z, b.pitch * b.z)
  return {
    z,
    pitch: vertical / z,
    size: mix(a.size, b.size),
    cy: mix(a.cy, b.cy),
    x: mix(a.x * a.z, b.x * b.z) / z,
    y: mix(a.y * a.z * a.pitch, b.y * b.z * b.pitch) / vertical,
  }
}
function finishCloseup(view) {
  if (!photo) return view
  const { lensWidth: w, h, closePitch } = cameraState.camera
  const lane = lanes[photo.index],
    p = runnerPoint(lane)
  const size = Math.min(w * 0.28, cameraState.camera.refH * 0.39, MIN_TRACK_HEIGHT - 14)
  // The cropped image is bottom-aligned. Centre its body, not its feet.
  const img = lane.img,
    bodyHeight = img.naturalWidth
      ? Math.min(size, (size * 1.14 * img.naturalHeight) / img.naturalWidth)
      : size
  const close = {
    x: p.x,
    y: p.y,
    z: w / 14,
    size,
    pitch: closePitch,
    cy: h * 0.5 + bodyHeight * 0.5 - size * 0.14,
  }
  const t = reduce.matches ? 1 : easeInOut((performance.now() - photo.start) / photoDuration)
  if (t === 1) return close
  const from = photo.overview ? mixView(view, framing(true), photo.overview) : view
  return mixView(from, close, t)
}
function showCrossing(lane) {
  const overview = mapAmount()
  cancelAnimationFrame(mapState.mapFrame)
  cancelAnimationFrame(photoFrame)
  setView(false)
  photo = { index: lane.index, start: performance.now(), overview }
  function zoom(now) {
    drawPositions()
    if (photo && !reduce.matches && now - photo.start < photoDuration)
      photoFrame = requestAnimationFrame(zoom)
  }
  zoom(photo.start)
}
function moveCameraTo(ids, title, animate) {
  const prior = animate && cameraState.camera ? currentView() : null
  if (title === '결승선' && prior) {
    const w = cameraState.camera.lensWidth
    finishLens = {
      size: prior.size / w,
      zoom: prior.z / w,
      distance: Math.max(1, H - Math.max(...lanes.map((lane) => runnerPoint(lane).x))),
    }
  }
  cameraState.follow = ids
  cameraState.label = title
  cameraState.pan = null
  if (prior && !reduce.matches) {
    cameraState.pan = { prior, start: motion.runMs, duration: title === '결승선' ? 1050 : 1250 }
  }
}
function currentView() {
  let view = framing(false)
  if (cameraState.pan) {
    const k = easeInOut((motion.runMs - cameraState.pan.start) / cameraState.pan.duration)
    if (k >= 1) cameraState.pan = null
    else view = mixView(cameraState.pan.prior, view, k)
  }
  return finishCloseup(view)
}
function trackLeaders(steps) {
  const lead = Math.max(...steps)
  if (lead >= SPRINT_STEP && progress.sprintTurn === null) progress.sprintTurn = progress.visualTurn
  const all = lanes.map((l) => l.index)
  let ids = all,
    title = lead > 0 || progress.visualTurn > 0 ? '전체 선수' : '출발선'
  if (lead >= LOCK_STEP) {
    title = '결승선'
  } else if (lead >= SPRINT_STEP) {
    // The 140 m checkpoint triggers the shot. Frame everyone past the bend.
    if (sprinters(steps).length >= 3) {
      title = '직선 구간'
      const common = packMetres()
      ids = lanes.filter((l) => runnerMetres(l, common) >= STRAIGHT_START).map((l) => l.index)
    }
  }
  if (cameraState.label === title) {
    cameraState.follow = ids
    return
  }
  moveCameraTo(ids, title, title === '직선 구간' || title === '결승선')
}
function resetShot() {
  cancelAnimationFrame(mapState.mapFrame)
  mapState.mapMove = null
  cancelAnimationFrame(photoFrame)
  photoFrame = 0
  photo = null
  finishLens = null
  progress.visualTurn = 0
  progress.sprintTurn = null
  const phases = crypto.getRandomValues(new Uint32Array(lanes.length))
  for (const lane of lanes) lane.pacePhase = (2 * PI * phases[lane.index]) / 4294967296
  cameraState.pan = null
  cameraState.follow = []
  cameraState.label = '출발선'
}
// The map button can reverse mid-move, even while the race clock is paused.
function mapAmount() {
  if (!mapState.mapMove) return Number(cameraState.wide)
  const t = easeInOut((performance.now() - mapState.mapMove.start) / 1050)
  const amount = mapState.mapMove.from + (Number(cameraState.wide) - mapState.mapMove.from) * t
  if (t === 1) mapState.mapMove = null
  return amount
}
function initCamera() {
  mapView.onpointerdown = (e) => e.stopPropagation()
  mapView.onclick = () => {
    const from = mapAmount()
    setView(!cameraState.wide)
    cancelAnimationFrame(mapState.mapFrame)
    if (!introState.introActive && !reduce.matches) mapState.mapMove = { from, start: performance.now() }
    function tick() {
      drawPositions()
      if (mapState.mapMove) mapState.mapFrame = requestAnimationFrame(tick)
    }
    tick()
  }
}

export {
  currentView,
  frameTrack,
  framing,
  initCamera,
  mapAmount,
  mixView,
  photo,
  photoFrame,
  resetShot,
  showCrossing,
  trackLeaders,
}
