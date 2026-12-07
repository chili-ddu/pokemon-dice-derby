import { introAssets, podiumArt } from '../assets/sprites.js'
import { playEffect } from '../audio/sound.js'
import { FINAL_MS, RESULT_MS } from '../game/rounds.js'
import { gameState } from '../game/state.js'
import { locale, ui } from '../locales/language.js'
import { formAt, lanes } from '../stadium/runners.js'
import { reduce } from '../stadium/track.js'
import { ordinal } from './common.js'
import { element } from './dom.js'
import { body, modal } from './elements.js'

function racePodium() {
  const podium = element('div', undefined, 'podium')
  podium.setAttribute('role', 'group')
  podium.setAttribute(
    'aria-label',
    locale.english
      ? 'Race ' + gameState.match.round + ' podium'
      : gameState.match.round + '경기 포켓몬 순위',
  )
  const ranks = gameState.match.result.ranks,
    group = (rank) => lanes.filter((l) => ranks[l.index] === rank)
  const second = group(2),
    third = group(3)
  // A tie for second occupies both silver steps. There is no bronze in that case.
  const split = Math.ceil(second.length / 2)
  const stands = [second.slice(0, split), group(1), second.length > 1 ? second.slice(split) : third]
  stands.forEach((members, side) => {
    if (!members.length) return
    const place = ranks[members[0].index],
      tied = group(place).length > 1
    const stand = element('div', undefined, 'podium-step'),
      team = element('div', undefined, 'podium-team')
    stand.dataset.place = place
    const count = members.length
    team.style.setProperty('--cols', Math.min(3, count))
    if (count > 1) team.style.setProperty('--size', count <= 2 ? '37px' : count <= 3 ? '30px' : '24px')
    for (const lane of members) {
      const [, id, name] = formAt(lane),
        clip = introAssets[id][0],
        dir = [1, 0, 7][side]
      const img = element('img'),
        stats = gameState.match.rollStats?.[lane.index]
      img.src = (clip.rows[dir] || clip.rows[0])[0]
      img.alt = ui(name)
      img.draggable = false
      img.title =
        ui(name) +
        (locale.english && stats
          ? ' · Rolls ' + stats.hits + ' · Bonuses ' + stats.bonuses
          : stats
            ? ' · 주사위 ' + stats.hits + '회 · 연속 보너스 ' + stats.bonuses + '회'
            : '')
      img.setAttribute('aria-label', img.title)
      const actor = element('span', undefined, 'podium-mon')
      actor.dataset.art = id
      actor.dataset.direction = [1, 0, 2][side]
      actor.append(img)
      team.append(actor)
    }
    const block = element('div', undefined, 'podium-block')
    block.append(ordinal(place, tied))
    stand.append(team, block)
    podium.append(stand)
  })
  return podium
}
// Animate the original pose frames, keeping the feet registered to the podium.
function playPodiumAction(actor, elapsed, winner) {
  const { ticks, sheets, kind } = podiumArt[actor.dataset.art]
  const sheet = sheets[actor.dataset.direction]
  const total = winner ? 5000 : 1300
  if (elapsed >= total) return
  const action = element('span', undefined, 'podium-action')
  action.setAttribute('aria-hidden', 'true')
  action.style.width = 'min(100%, calc(var(--height) * ' + sheet.w / sheet.body + '))'
  action.style.aspectRatio = sheet.w + '/' + sheet.h
  action.style.backgroundImage = 'url(' + sheet.src + ')'
  action.style.backgroundSize = ticks.length * 100 + '% 100%'
  const ticksPerCycle = ticks.reduce((a, b) => a + b, 0)
  let tick = 0
  const frames = ticks.map((time, i) => {
    const offset = tick / ticksPerCycle
    tick += time
    return { offset, backgroundPosition: (i * 100) / (ticks.length - 1) + '% 0%', easing: 'steps(1)' }
  })
  const iterations = winner ? (kind === 'Hop' ? 5 : 4) : 2
  const timing = { duration: total / iterations, iterations, delay: -elapsed }
  const idle = actor.querySelector('img')
  actor.append(action)
  if (elapsed < 0) action.animate([{ opacity: 0 }, { opacity: 0 }], { duration: -elapsed })
  idle.animate([{ opacity: 0 }, { opacity: 0 }], timing)
  const playback = action.animate(frames, timing)
  playback.onfinish = () => action.remove()
}
function evolveOnPodium(actor, nextId, elapsed) {
  const idle = actor.querySelector('img'),
    future = element('img')
  future.src = introAssets[nextId][0].rows[0][0]
  future.alt = ''
  future.setAttribute('aria-hidden', 'true')
  actor.append(future)
  // Both silhouettes stay centred. Each exchange is faster than the last.
  const beats = [0, 450, 990, 1430, 1780, 2050, 2260, 2440, 2590, 2720, 2830, 3000]
  const cycle = (incoming) =>
    beats.map((ms, i) => {
      const showNext = (i >= 2 && i % 2 === 0) || i === beats.length - 1
      const scale = incoming === showNext ? 1 : 0
      return { offset: ms / 3000, transform: 'scale(' + scale + ')', easing: 'ease-in-out' }
    })
  const timing = { duration: 3000, delay: -elapsed, fill: 'both' }
  idle.animate(cycle(false), timing)
  future.animate(cycle(true), timing)
}
// Use the result clock so joining or reopening mid-celebration never replays it.
function podiumTimeline(podium) {
  const lane = lanes[gameState.match.result.winner],
    team = podium.querySelector('[data-place="1"] .podium-team')
  const actor = team.querySelector('.podium-mon'),
    img = actor.querySelector('img'),
    original = formAt(lane)
  // Preview only. prepare() still applies the win exactly once for the next race.
  const next = formAt(lane, gameState.match.winsByLane[lane.index] + 1)
  const evolves = next !== original
  const suffix = img.title.slice(ui(original[2]).length)
  return (elapsed) => {
    const moment = elapsed < 5000 ? 'cheer' : evolves && elapsed < 8000 ? 'glow' : 'rest'
    const [, id, name] = elapsed >= 8000 ? next : original
    if (img.alt !== ui(name)) {
      img.src = introAssets[id][0].rows[0][0]
      img.alt = ui(name)
      img.title = ui(name) + suffix
      img.setAttribute('aria-label', img.title)
      if (elapsed >= 8000) {
        if (elapsed < 8250) playEffect('evolve', 0.65)
        if (!reduce.matches && elapsed < 9500) {
          for (const other of podium.querySelectorAll('.podium-step:not([data-place="1"]) .podium-mon')) {
            playPodiumAction(other, elapsed - 8000 - (other.dataset.direction === '1' ? 70 : 160), false)
          }
        }
      }
    }
    if (team.dataset.moment !== moment) {
      // Remove only temporary podium artwork. Gameplay still uses the pre-win form.
      img.getAnimations().forEach((a) => a.cancel())
      while (actor.lastElementChild !== img) actor.lastElementChild.remove()
      const start = moment === 'glow' ? 5000 : 0
      team.style.setProperty('--offset', start - elapsed + 'ms')
      team.dataset.moment = moment
      if (!reduce.matches) {
        if (moment === 'cheer') playPodiumAction(actor, elapsed, true)
        if (moment === 'glow') evolveOnPodium(actor, next[1], elapsed - start)
      }
    }
  }
}
function showResultCountdown(podium) {
  const table = gameState.match,
    round = table.round,
    last = round === 4
  const duration = last ? FINAL_MS : RESULT_MS,
    localEnd = Date.now() + duration
  const updatePodium = podiumTimeline(podium)
  const tip = element('small', undefined, 'choice-tip')
  body.append(tip)
  function tick() {
    if (
      !tip.isConnected ||
      !modal.open ||
      gameState.match !== table ||
      table.round !== round ||
      table.phase !== 'settled'
    )
      return
    const left = (table.stageUntil || localEnd) - Date.now()
    updatePodium(duration - left)
    if (left <= 0) {
      tip.textContent = last ? ui('대기실로 돌아가는 중…') : ui('트레이너 카드 선택으로 넘어가는 중…')
      return
    }
    const seconds = Math.ceil(left / 1000)
    tip.textContent = locale.english
      ? (last ? 'Lobby in ' : 'Choose a card in ') + seconds + 's'
      : seconds + (last ? '초 후 대기실로 돌아가.' : '초 후 트레이너 카드 선택으로 넘어가.')
    setTimeout(tick, left - (seconds - 1) * 1000)
  }
  tick()
}

export { racePodium, showResultCountdown }
