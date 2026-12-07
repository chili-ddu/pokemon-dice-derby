import { MAX_DRIFT, RACE_METRES, SHARED_METRES, SPRINT_METRES, metresAt } from '../game/rules.ts'
import { raceState } from '../game/raceState.js'
import { locale, ui } from '../locales/language.js'
import { screenPoint } from './geometry.ts'
import { progress, sharedDistance } from './progress.ts'
import { formAt, lanes, liveDistance, liveProfile } from './runners.js'
import { motion } from './state.js'
import { rankList } from '../ui/elements.js'

const oval = document.querySelector('#oval'),
  ctx = oval.getContext('2d')
const mapHud = document.querySelector('#mapHud'),
  betSign = document.querySelector('#betSign')
const mapView = document.querySelector('#mapView'),
  map = mapView.firstChild.getContext('2d')
const reduce = matchMedia('(prefers-reduced-motion: reduce)')
const world = document.createElement('canvas'),
  art = new Image(),
  S = 8,
  WX = 144,
  WY = 148
world.width = WX * 2 * S
world.height = WY * 2 * S
function visibleLead() {
  return Math.max(...lanes.map((l) => l.visibleSteps))
}
function packMetres() {
  // Distribute any reserve over the whole winning move, including multi-step bonuses.
  if (motion.chase?.finishFrom != null) {
    const t = Math.max(0, Math.min(1, (motion.runMs - motion.chase.at) / motion.chase.duration))
    return motion.chase.finishFrom + (SHARED_METRES - motion.chase.finishFrom) * t
  }
  return sharedDistance(visibleLead(), progress.visualTurn)
}
function leaderMetres() {
  return packMetres() + metresAt(visibleLead())
}
function creditedMetres(steps, common = packMetres()) {
  const total = metresAt(steps) + common
  return total >= RACE_METRES ? RACE_METRES : Math.min(RACE_METRES - 1, Math.round(total))
}
const remaining = (steps) => RACE_METRES - creditedMetres(steps) + 'm'
// Vary speed smoothly with distance. The amplitude is bounded by 2 m and fades
// at the start, sprint marker and finish. A full step leaves at least 80/15 - 4 m.
function pictureMetres(base, phase, common) {
  const taper = Math.max(
    0,
    Math.min(
      1,
      base / 6,
      Math.abs(SPRINT_METRES - base) / 6,
      (RACE_METRES - base) / 6,
      (SHARED_METRES - common) / 6,
    ),
  )
  return base + MAX_DRIFT * taper * Math.sin(phase + base * 0.24)
}
function runnerMetres(lane, common = packMetres()) {
  return pictureMetres(metresAt(lane.visibleSteps) + common, lane.pacePhase ?? 0, common)
}
function runnerPoint(lane) {
  return screenPoint(lane.index, runnerMetres(lane))
}
function showDistance(badge, metres) {
  const text = metres + 'm'
  if (badge.textContent === text) return
  badge.textContent = text
  badge.setAttribute('aria-label', (locale.english ? 'Distance ' : '달린 거리 ') + text)
}
function refreshDistances() {
  const common = packMetres()
  for (const lane of lanes) {
    const row = rankList.children[lane.index]
    if (!row?.classList.contains('rank-bet')) continue
    const metres = creditedMetres(lane.steps, common)
    if (lane.index === raceState.previous && !liveProfile.hidden) showDistance(liveDistance, metres)
    const badge = row.querySelector('.step-count')
    if (badge.textContent === metres + 'm') continue
    showDistance(badge, metres)
    lane.img.alt =
      ui(formAt(lane)[2]) +
      (locale.english ? ' · Remaining ' : ' 남은 거리 ') +
      (RACE_METRES - metres) +
      'm'
  }
}

export {
  S,
  WX,
  WY,
  art,
  betSign,
  creditedMetres,
  ctx,
  leaderMetres,
  map,
  mapHud,
  mapView,
  oval,
  packMetres,
  reduce,
  refreshDistances,
  remaining,
  runnerMetres,
  runnerPoint,
  showDistance,
  visibleLead,
  world,
}
