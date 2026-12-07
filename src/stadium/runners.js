import { teamWalks } from '../assets/sprites.js'
import { entrants, teams } from '../data/entrants.js'
import { raceState } from '../game/raceState.js'
import { gameState } from '../game/state.js'
import { locale, ui } from '../locales/language.js'
import { remaining } from './track.js'
import { animateStrip, element } from '../ui/dom.js'
import { board } from '../ui/elements.js'

const course = board.querySelector('.course'),
  diceBox = document.querySelector('#diceBox')
const lanes = entrants.map(([label, color, forms], index) => {
  const team = teams[color]
  const depth = ((index + 0.64) * 0.0801) / 0.812
  const shadow = document.createElement('span')
  shadow.className = 'footprint'
  const token = document.createElement('div'),
    img = document.createElement('img')
  token.className = 'runner'
  shadow.style.top = token.style.top = depth * 100 + '%'
  token.append(img)
  course.append(shadow, token)
  const slot = element('li', undefined, 'roll-slot'),
    number = element('b', label),
    figure = element('img')
  slot.style.setProperty('--team', team.ink)
  number.setAttribute('aria-label', label.replace(',', locale.english ? ' or ' : ' 또는 '))
  const nap = element('span', 'Z', 'nap'),
    sleeper = element('span', undefined, 'walker sleeper')
  nap.setAttribute('aria-hidden', 'true')
  sleeper.setAttribute('aria-hidden', 'true')
  slot.style.setProperty('--nap', -((index * 1.27) % 3.3) + 's')
  figure.draggable = false
  figure.className = 'awake'
  const count = element('span', undefined, 'roll-count')
  slot.append(number, sleeper, figure, nap, count)
  diceBox.append(slot)
  return {
    token,
    img,
    forms,
    shadow,
    depth,
    slot,
    figure,
    sleeper,
    count,
    index,
    bonus: team.bonus,
    steps: 0,
    visibleSteps: 0,
  }
})
function formAt(lane, wins = gameState.match.winsByLane[lane.index]) {
  return lane.forms.findLast(([required]) => required <= wins)
}
function paint(lane) {
  const [, id, name] = formAt(lane)
  lane.frame = 0
  lane.art = id
  lane.img.alt = ui(name) + (locale.english ? ' · Remaining ' : ' 남은 거리 ') + remaining(lane.steps)
  if (lane.trayForm !== id) {
    lane.trayForm = id
    lane.figure.src = teamWalks[id].frames[0]
    lane.figure.alt = ui(name)
    animateStrip(lane.sleeper, teamWalks[id].sleep, lane.index)
  }
}
const liveProfile = board.querySelector('#liveProfile'),
  liveFace = board.querySelector('#liveFace')
const liveRank = board.querySelector('#liveRank'),
  liveDistance = board.querySelector('#liveDistance')
const starPath =
  'M16.7 4Q20 -1.7 23.3 4L27 10.5Q27.6 11.6 29 11.8L36 13Q41.2 14 37.3 18.9L32.4 24.1Q31.6 25 31.8 26.5L32.8 33Q33.5 38.5 28.3 36.2L21.5 33Q20 32.3 18.5 33L11.7 36.2Q6.5 38.5 7.2 33L8.2 26.5Q8.4 25 7.6 24.1L2.7 18.9Q-1.2 14 4 13L11 11.8Q12.4 11.6 13 10.5Z'
const rollStar = element('span', undefined, 'roll-star')
function renderRollCounts() {
  for (const lane of lanes) {
    const hits = gameState.match.rollStats?.[lane.index]?.hits
    const value = hits ? String(hits) : ''
    if (lane.count.textContent === value) continue
    lane.count.textContent = value
    if (hits)
      lane.count.setAttribute('aria-label', locale.english ? hits + ' rolls' : '누적 ' + hits + '회')
    else lane.count.removeAttribute('aria-label')
  }
  if (raceState.streak < 2 || raceState.previous < 0) {
    rollStar.remove()
    return
  }
  rollStar.lastElementChild.textContent = raceState.streak
  rollStar.setAttribute('aria-label', raceState.streak + (locale.english ? ' in a row' : '연속'))
  rollStar.classList.toggle('long-run', raceState.streak >= 3)
  rollStar.classList.toggle('double-digit', raceState.streak >= 10)
  lanes[raceState.previous].slot.append(rollStar)
}
function highlightRoll(index) {
  for (const lane of lanes) lane.slot.removeAttribute('aria-current')
  if (index !== undefined) lanes[index].slot.setAttribute('aria-current', 'true')
}
function initRunners() {
  rollStar.innerHTML = `<svg viewBox="0 0 40 40" aria-hidden="true">
    <defs>
      <linearGradient id="streakGold" x2="0" y2="1">
        <stop stop-color="#fffba0"/><stop offset=".46" stop-color="#ffe448"/><stop offset="1" stop-color="#ffb011"/>
      </linearGradient>
      <path id="streakShape" d="${starPath}"/>
    </defs>
    <use href="#streakShape" y="1" stroke="#70320c" stroke-width="3.4" fill="#e6710b"/>
    <use href="#streakShape" transform="translate(0 1) scale(1 .93)" fill="url(#streakGold)" stroke="#fff4ae" stroke-width="1.5"/>
    <path d="m16 10 2.8-4.5M5.2 16.3l4.3-.7" stroke="white" stroke-width="2.4" stroke-linecap="round"/>
  </svg><span></span>`
}

export {
  formAt,
  highlightRoll,
  initRunners,
  lanes,
  liveDistance,
  liveFace,
  liveProfile,
  liveRank,
  paint,
  renderRollCounts,
}
