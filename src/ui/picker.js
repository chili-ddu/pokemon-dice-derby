import { playEffect } from '../audio/sound.js'
import { laneColors, teams } from '../data/entrants.js'
import { exoticRules, rocketEnglish } from '../game/markets.js'
import { gameState } from '../game/state.js'
import { locale, ui } from '../locales/language.js'
import { sendAction } from '../network/actions.js'
import { session } from '../network/session.js'
import { formAt, lanes } from '../stadium/runners.js'
import { reduce } from '../stadium/track.js'
import { placedChip } from './board.js'
import { availableTokens, decorateToken, playerColors, rankedText } from './common.js'
import { control, element } from './dom.js'
import { byId, choices, picker, spotList } from './elements.js'
import { handArc, stopBoardFlights } from './hand.js'
import { boards } from './layout.js'
import { chairOf } from './lobby.js'
import { viewport } from './viewport.js'

// Only the artwork travels. The live betting button keeps its place, identity and focus.
let betFlight = null
const landing = byId('cardLanding'),
  cardPerspective = 540
function cardPose(box, width, height, tilt = 0, zoom = 1, arc = 0) {
  const origin = boards.getBoundingClientRect()
  const x = (box.left + box.width / 2 - origin.left) / viewport.gameScale - width / 2
  const y = (box.top + box.height / 2 - origin.top) / viewport.gameScale - height / 2 - arc
  return (
    'translate(' +
    x +
    'px,' +
    y +
    'px) perspective(' +
    cardPerspective +
    'px) rotateX(' +
    tilt +
    'deg) scale(' +
    zoom +
    ')'
  )
}
function landCard(animate) {
  if (!betFlight || picker.hidden) return
  const { node, width, height, from } = betFlight
  const box = landing.getBoundingClientRect()
  betFlight.lastBox = box
  // Keep the near edge inside the screen and center the projected card, not its pivot.
  const tilt = 51,
    rad = (tilt * Math.PI) / 180
  const depth = (height * Math.sin(rad)) / (2 * cardPerspective)
  const maxWidth = boards.clientWidth * 0.89
  const zoom = Math.min(
    box.width / viewport.gameScale / width,
    box.height / viewport.gameScale / height,
    maxWidth / (width + maxWidth * depth),
  )
  const half = (height * zoom * Math.cos(rad)) / (2 * (1 - (zoom * depth) ** 2))
  const shift = half * zoom * depth
  picker.style.setProperty('--card-half', half + 'px')
  const end = cardPose(box, width, height, tilt, zoom, shift)
  node.getAnimations().forEach((a) => a.cancel())
  node.style.transform = end
  if (!animate || reduce.matches) return
  const mid = {
    left: from.left * 0.46 + box.left * 0.54,
    top: from.top * 0.46 + box.top * 0.54,
    width: from.width * 0.46 + box.width * 0.54,
    height: from.height * 0.46 + box.height * 0.54,
  }
  node.animate(
    [
      { transform: cardPose(from, width, height), offset: 0 },
      { transform: cardPose(mid, width, height, 24, 1 + (zoom - 1) * 0.58, 14), offset: 0.44 },
      { transform: cardPose(box, width, height, tilt + 2, zoom * 1.01, shift + 1), offset: 0.86 },
      { transform: end, offset: 1 },
    ],
    { duration: 425, easing: 'cubic-bezier(.28,.06,.23,1)' },
  )
}
function takeCard(card, from) {
  stopBoardFlights(card)
  const node = element('div', undefined, 'travelling-card')
  for (const cls of ['props', 'team-cards', 'rank-bet'])
    if (card.parentElement.classList.contains(cls)) node.classList.add(cls)
  node.dataset.front = ''
  const face = card.cloneNode(true)
  // Preserve the selected sprite frame while enlarging the original artwork.
  const strips = card.querySelectorAll('.stride')
  face
    .querySelectorAll('.stride')
    .forEach((strip, i) => (strip.style.transform = getComputedStyle(strips[i]).transform))
  face.classList.remove('card-away')
  face.setAttribute('aria-describedby', 'betCondition')
  face.setAttribute('aria-controls', 'tokenPicker')
  face.setAttribute('aria-label', card.getAttribute('aria-label') + ' · ' + ui('닫기'))
  face.onclick = (e) => {
    if (betFlight?.node !== node) return
    dismissPicker()
    if (!e.detail) card.focus({ preventScroll: true })
  }
  face.removeAttribute('data-spot')
  for (const field of face.querySelectorAll('[data-spot]')) field.removeAttribute('data-spot')
  const width = from.width / viewport.gameScale,
    height = from.height / viewport.gameScale
  node.style.width = width + 'px'
  node.style.height = height + 'px'
  node.append(face)
  picker.append(node)
  card.classList.add('card-away')
  betFlight = { card, node, from, width, height, drops: new Set() }
  landCard(true)
}
function returnCard() {
  if (!betFlight) return
  const { node, card, width, height, toss } = betFlight
  for (const finish of betFlight.drops) finish()
  if (toss) {
    clearTimeout(toss.timeout)
    if (toss.landed) {
      toss.landed.parentElement?.classList.remove('open')
      toss.landed.style.removeProperty('display')
    }
  }
  betFlight = null
  delete node.dataset.front
  node.firstElementChild.tabIndex = -1
  node.setAttribute('aria-hidden', 'true')
  const target = card.getBoundingClientRect(),
    bounds = spotList.getBoundingClientRect()
  const clear = () => {
    node.remove()
    if (betFlight?.card !== card) card.classList.remove('card-away')
  }
  if (reduce.matches || !card.isConnected || target.bottom <= bounds.top || target.top >= bounds.bottom) {
    clear()
    return
  }
  const current = getComputedStyle(node).transform
  node.getAnimations().forEach((a) => a.cancel())
  boards.append(node)
  const back = node.animate([{ transform: current }, { transform: cardPose(target, width, height) }], {
    duration: 210,
    easing: 'cubic-bezier(.3,0,.45,1)',
    fill: 'forwards',
  })
  back.finished.then(clear, clear)
}
function dismissPicker() {
  if (picker.hidden) return
  returnChips()
  returnCard()
  picker.hidden = true
  spotList.querySelector('[aria-expanded=true]')?.setAttribute('aria-expanded', 'false')
  choices.replaceChildren()
  choices.hidden = true
}
// Pick the first open hole again on the host, since another player may just have bet.
// An allowed VIP shared bet is only used when no ordinary hole is available.
function betTarget(player, index, spot) {
  if (!spot) return null
  if (spot.tab !== 'exotic') return gameState.match.canPlace(player, index, spot) ? spot : null
  let shared = null
  for (const slot of gameState.match.spots) {
    if (slot.exotic !== spot.exotic || !gameState.match.canPlace(player, index, slot)) continue
    if (!gameState.match.occupants(slot).length) return slot
    shared ??= slot
  }
  return shared
}
// The stack keeps only an empty position while its actual disc is in the picker.
const movingChips = new Map()
function homeSlot(index) {
  return byId('chipCounts').querySelector('.mine .stack-disc[data-token="' + index + '"]')
}
function returnChips(keep = new Set()) {
  const returns = []
  const base = boards.getBoundingClientRect()
  for (const chip of choices.children) {
    const key = chip.dataset.token,
      disc = chip.firstElementChild
    if (!disc || keep.has(key)) continue
    const slot = homeSlot(key)
    const start = disc.getBoundingClientRect(),
      end = slot?.getBoundingClientRect()
    const finish = () => {
      if (movingChips.get(key) !== disc) return
      movingChips.delete(key)
      disc.classList.remove('returning-chip')
      disc.removeAttribute('style')
      const home = homeSlot(key)
      if (home) home.replaceChildren(disc)
      else disc.remove()
    }
    chip.style.visibility = 'hidden'
    if (!end?.width || !start.width || reduce.matches) {
      finish()
      continue
    }
    const dx = (end.left + end.width / 2 - start.left - start.width / 2) / viewport.gameScale
    const dy = (end.top + end.height / 2 - start.top - start.height / 2) / viewport.gameScale
    disc.style.setProperty('--player', picker.style.getPropertyValue('--chip-ink'))
    disc.style.setProperty('--diameter', start.width / viewport.gameScale + 'px')
    disc.style.left = (start.left - base.left) / viewport.gameScale + 'px'
    disc.style.top = (start.top - base.top) / viewport.gameScale + 'px'
    disc.classList.add('returning-chip')
    disc.setAttribute('aria-hidden', 'true')
    boards.append(disc)
    const back = disc.animate(
      [
        { transform: 'none' },
        {
          transform:
            'translate(' +
            dx +
            'px,' +
            dy +
            'px) scale(' +
            (slot.offsetWidth * viewport.gameScale) / start.width +
            ')',
        },
      ],
      { duration: 265, easing: 'cubic-bezier(.35,0,.32,1)' },
    )
    back.onfinish = finish
    returns.push(back.finished)
  }
  return returns
}
// Leave the seated chip visible while the unused chips pass behind the card.
function finishPlacement(flight) {
  if (flight !== betFlight) return
  if (flight.toss?.landed) {
    flight.toss.landed.parentElement.classList.remove('open')
    flight.toss.landed.style.removeProperty('display')
  }
  const returns = returnChips()
  if (!returns.length) {
    dismissPicker()
    return
  }
  Promise.allSettled(returns).then(() => {
    if (betFlight === flight) dismissPicker()
  })
}
function spreadChips(starts) {
  for (const [i, chip] of Array.from(choices.children).entries()) {
    const key = chip.dataset.token,
      slot = homeSlot(key)
    const disc =
      movingChips.get(key) ?? slot?.firstElementChild ?? element('span', undefined, 'placed-chip')
    const start = starts.get(key) ?? disc.getBoundingClientRect()
    disc.getAnimations().forEach((a) => {
      a.onfinish = null
      a.cancel()
    })
    disc.classList.remove('returning-chip')
    disc.removeAttribute('style')
    disc.textContent = chip.textContent
    if (chip.dataset.vip) disc.dataset.vip = chip.dataset.vip
    movingChips.set(key, disc)
    chip.replaceChildren(disc)
    if (reduce.matches || !start.width) continue
    const end = chip.getBoundingClientRect()
    const dx = (start.left + start.width / 2 - end.left - end.width / 2) / viewport.gameScale
    const dy = (start.top + start.height / 2 - end.top - end.height / 2) / viewport.gameScale
    const switching = starts.has(key)
    chip.animate(
      [
        { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + start.width / end.width + ')' },
        { transform: 'translateY(-3px) scale(1.03)', offset: 0.83 },
        { transform: 'none' },
      ],
      {
        delay: switching ? 0 : 75 + i * 30,
        duration: switching ? 180 : 355,
        easing: 'cubic-bezier(.22,.6,.32,1)',
        fill: 'backwards',
      },
    )
  }
}
// Send immediately. Only the confirmed slot tells us where a multi-hole bet landed.
function startToss(chip, index) {
  const flight = betFlight
  const toss = (flight.toss = { chip, index, player: gameState.viewer })
  for (const other of choices.children) other.disabled = true
  // A rejected or disconnected request may never receive a matching bet.
  toss.timeout = setTimeout(() => {
    if (betFlight === flight) dismissPicker()
  }, 1600)
}
function resolveToss(flight) {
  const toss = flight.toss
  if (toss.landed) return
  const { chip, index, player } = toss
  const bet = gameState.match.bets.find((b) => b.player === player && b.token === index)
  if (!bet) {
    if (!betTarget(player, index, gameState.match.slots.get(flight.card.dataset.spot))) dismissPicker()
    return
  }
  clearTimeout(toss.timeout)
  const slot = gameState.match.slots.get(bet.spot)
  const hole = flight.node.querySelectorAll('.token-seat')[(slot.seat ?? 1) - 1]
  if (!hole || reduce.matches) {
    dismissPicker()
    return
  }
  landCard(false)
  // Let the hand keep spreading until confirmation, then continue from the visible pose.
  const origin = chip.getBoundingClientRect()
  chip.getAnimations().forEach((a) => a.cancel())
  const start = chip.getBoundingClientRect(),
    end = hole.getBoundingClientRect()
  if (!start.width || !end.width) {
    dismissPicker()
    return
  }
  const dx = (end.left + end.width / 2 - start.left - start.width / 2) / viewport.gameScale
  const dy = (end.top + end.height / 2 - start.top - start.height / 2) / viewport.gameScale
  const sx = end.width / start.width,
    sy = end.height / start.height
  // A fast tap can catch a chip while it is still spreading from the hand.
  const startX = (origin.left + origin.width / 2 - start.left - start.width / 2) / viewport.gameScale
  const startY = (origin.top + origin.height / 2 - start.top - start.height / 2) / viewport.gameScale
  const size = origin.width / start.width
  const lift = Math.max(42, Math.abs(dy) * 0.46 + 12)
  const frame = (offset, x, y, w, h, angle = 0) => ({
    offset,
    transform: 'translate(' + x + 'px,' + y + 'px) rotate(' + angle + 'deg) scale(' + w + ',' + h + ')',
  })
  const frames = []
  for (let i = 0; i <= 24; i++) {
    const t = i / 24,
      arc = 4 * t * (1 - t),
      tilt = t * t
    frames.push(
      frame(
        0.72 * t,
        startX * (1 - t) + dx * t,
        startY * (1 - t) + dy * t - lift * arc,
        size + (sx - size) * tilt + 0.14 * arc,
        size + (sy - size) * tilt + 0.07 * arc,
        arc * (dx < 0 ? -14 : 14),
      ),
    )
  }
  frames.push(
    frame(0.76, dx, dy + 1, sx * 1.04, sy * 0.9),
    frame(0.83, dx, dy - 8, sx, sy * 1.1),
    frame(0.91, dx, dy, sx, sy),
    frame(1, dx, dy, sx, sy),
  )
  const landed = (toss.landed = placedChip(bet))
  landed.style.display = 'none'
  hole.dataset.player = player
  hole.classList.add('open')
  hole.replaceChildren(landed)
  chip.dataset.toss = ''
  const jump = chip.animate(frames, { duration: 535, fill: 'forwards' })
  jump.onfinish = () => finishPlacement(flight)
}
// Compare the refreshed board with the raised card, so repeated room updates
// and bets already on the card when it opened never replay a drop.
function syncRivalChips(flight, moves) {
  const holes = flight.node.querySelectorAll('.token-seat')
  flight.card.querySelectorAll('.token-seat').forEach((seat, i) => {
    const hole = holes[i],
      owner = seat.dataset.player
    if (!hole || owner === undefined || owner === String(gameState.viewer) || owner === hole.dataset.player)
      return
    const landed = seat.firstElementChild.cloneNode(true)
    hole.dataset.player = owner
    hole.replaceChildren(landed)
    if (reduce.matches) {
      hole.classList.remove('open')
      return
    }
    // Measure the final pose without cancelling the card's ongoing approach.
    const opening = flight.node.getAnimations()[0]
    const remaining = opening ? opening.effect.getComputedTiming().endTime - opening.currentTime : 0
    const style = flight.node.style
    if (opening) style.setProperty('transform', style.transform, 'important')
    const box = hole.getBoundingClientRect(),
      base = picker.getBoundingClientRect()
    if (opening) style.setProperty('transform', style.transform)
    if (!box.width) {
      hole.classList.remove('open')
      return
    }
    const chip = landed.cloneNode(true)
    chip.classList.add('rival-chip')
    chip.setAttribute('aria-hidden', 'true')
    chip.style.setProperty('--size', box.width / viewport.gameScale + 'px')
    chip.style.left = (box.left - base.left) / viewport.gameScale + 'px'
    chip.style.top = (box.top - base.top + (box.height - box.width) / 2) / viewport.gameScale + 'px'
    picker.append(chip)
    hole.classList.add('open')
    landed.style.display = 'none'
    const height = (box.top - base.top + box.width) / viewport.gameScale
    const tilt = box.height / box.width
    const move = moves.find((m) => m.hole === seat && String(m.bet.player) === owner)
    // Contact comes after 62% of the flight, once the card has reached the viewer.
    const impact = 0.62
    const entry = move
      ? handArc(move.from, box, impact, true)
      : [
          {
            transform: 'translateY(-' + height + 'px) rotate(-24deg)',
            offset: 0,
            easing: 'cubic-bezier(.36,.13,.76,.52)',
          },
        ]
    const drop = chip.animate(
      [
        ...entry,
        {
          transform: 'translateY(0) rotate(0deg) scale(1.05,' + tilt * 0.86 + ')',
          offset: 0.66,
          easing: 'ease-out',
        },
        { transform: 'translateY(-12px) scale(1,' + tilt * 1.16 + ')', offset: 0.76, easing: 'ease-in' },
        { transform: 'translateY(0) scale(1,' + tilt + ')', offset: 0.89 },
        { transform: 'translateY(0) scale(1,' + tilt + ')' },
      ],
      { duration: Math.max(540, remaining / impact), fill: 'forwards' },
    )
    const finish = () => {
      drop.onfinish = null
      chip.remove()
      landed.style.removeProperty('display')
      hole.classList.remove('open')
      flight.drops.delete(finish)
    }
    flight.drops.add(finish)
    drop.onfinish = () => {
      finish()
      if (flight.claimed && !flight.drops.size) finishPlacement(flight)
    }
  })
}
function syncPicker(tokens) {
  if (picker.hidden) return
  if (betFlight?.claimed) return
  if (betFlight?.toss) {
    resolveToss(betFlight)
    return
  }
  const button = spotList.querySelector('[aria-expanded=true]')
  const spot = gameState.match.slots.get(button?.dataset.spot)
  const usable = spot ? tokens.filter((t) => betTarget(gameState.viewer, t.index, spot)) : []
  if (!usable.length || picker.dataset.player !== String(gameState.viewer)) {
    dismissPicker()
    return
  }
  const indices = usable.map((t) => t.index).join(',')
  if (choices.dataset.indices === indices) return
  const starts = new Map(Array.from(choices.children, (c) => [c.dataset.token, c.getBoundingClientRect()]))
  returnChips(new Set(usable.map((t) => String(t.index))))
  choices.dataset.indices = indices
  showBetPoints(spot, usable)
  choices.replaceChildren(
    ...usable.map(({ token, index }) => {
      const chip = control(
        token.value,
        () => {
          if (
            picker.hidden ||
            button.getAttribute('aria-expanded') !== 'true' ||
            gameState.match.slots.get(spot.id) !== spot
          )
            return
          const target = betTarget(gameState.viewer, index, spot)
          if (!target) {
            syncPicker(availableTokens())
            return
          }
          const keyboard = chip.matches(':focus-visible')
          if (!betFlight || betFlight.toss || betFlight.claimed) return
          showBetPoints(spot, usable, token)
          startToss(chip, index)
          if (keyboard) button.focus({ preventScroll: true })
          sendAction({
            kind: 'bet',
            spot: target.id,
            token: index,
            round: gameState.match.round,
            game: session.room.gameId,
          })
        },
        'chip',
      )
      chip.dataset.token = index
      const { gain, loss } = gameState.match.betPoints(
        gameState.match.players[gameState.viewer],
        spot,
        token,
      )
      chip.setAttribute(
        'aria-label',
        decorateToken(chip, gameState.viewer, index) +
          (locale.english
            ? ' · Gain ' + gain + 'pt · Lose ' + loss + 'pt'
            : ' · 적중 시 ' + gain + 'pt 획득 · 실패 시 ' + loss + 'pt 차감'),
      )
      return chip
    }),
  )
  choices.style.setProperty('--total', usable.length)
  choices.scrollLeft = 0
  spreadChips(starts)
}
function showBetPoints(spot, usable, selected) {
  const p = gameState.match.players[gameState.viewer],
    line = byId('betPoints')
  const { mult, bonus, gain, loss } = gameState.match.betPoints(p, spot, selected ?? { value: 1 })
  const win = selected
    ? '+' + gain + 'pt'
    : (locale.english ? 'Chip × ' : '칩 숫자 × ') + mult + 'pt' + (bonus ? ' + ' + bonus + 'pt' : '')
  const penalty = (n) => (n ? '−' + n + 'pt' : '0pt')
  line.replaceChildren(
    element('span', (locale.english ? 'Hit ' : '적중 시 ') + win, 'gain'),
    '  ·  ',
    element('span', (locale.english ? 'Miss ' : '실패 시 ') + penalty(loss), loss ? 'loss' : ''),
  )
  if (selected) return
  const special = new Map()
  for (const { token } of usable) {
    if (!token.bonus) continue
    const amount = gameState.match.betPoints(p, spot, token).loss
    if (amount !== loss) special.set(token.value, amount)
  }
  if (!special.size) return
  const extra = element('div', undefined, 'exceptions')
  for (const [value, amount] of special) {
    if (extra.childElementCount) extra.append(' · ')
    extra.append(
      element(
        'span',
        (locale.english ? 'Extra ' + value + ' miss ' : '추가 ' + value + ' 실패 시 ') + penalty(amount),
      ),
    )
  }
  line.append(extra)
}
function describeBet(spot) {
  const name = (i) => ui(formAt(lanes[i])[2])
  if (locale.english) {
    if (spot.tab === 'rank')
      return name(spot.lane) + (spot.limit === 1 ? ' wins' : ' finishes in the top ' + spot.limit)
    if (spot.tab === 'color')
      return spot.color === '검정'
        ? 'Mimikyu finishes 5위 or lower'
        : 'Any ' + ui(teams[spot.color].name) + ' team member wins'
    if (spot.tab === 'exotic') return rocketEnglish[spot.exotic][1]
    const rival =
      spot.right.length === 1
        ? name(spot.right[0])
        : 'the whole ' + ui(teams[laneColors[spot.right[0]]].name) + ' team'
    return name(spot.left) + ' finishes ahead of ' + rival
  }
  const subject = (i) => {
    const n = name(i)
    return n + ((n.charCodeAt(n.length - 1) - 0xac00) % 28 ? '이' : '가')
  }
  switch (spot.tab) {
    case 'rank':
      return (
        subject(spot.lane) + ' ' + (spot.limit === 1 ? '우승하면' : spot.limit + '위 안에 들면') + ' 적중'
      )
    case 'color':
      return spot.color === '검정'
        ? '따라큐가 5위 이하로 마치면 적중'
        : teams[spot.color].name + ' 팀에서 한 마리라도 우승하면 적중'
    case 'prop': {
      const [first] = spot.right
      const rival = spot.right.length === 1 ? name(first) : teams[laneColors[first]].name + ' 팀 전원'
      return subject(spot.left) + ' ' + rival + '보다 앞서면 적중'
    }
    case 'exotic':
      return exoticRules[spot.exotic][4]
  }
}
function chooseToken(spot, button) {
  if (betFlight?.toss || betFlight?.claimed) return
  // A tap behind the raised card dismisses it without picking a different bet.
  if (!picker.hidden) {
    dismissPicker()
    return
  }
  const tokens = availableTokens()
  if (!tokens.some((t) => betTarget(gameState.viewer, t.index, spot))) return
  playEffect('card', 0.55)
  const from = button.getBoundingClientRect()
  button.setAttribute('aria-expanded', 'true')
  picker.dataset.player = gameState.viewer
  picker.dataset.type = spot.tab
  rankedText(byId('betRule'), describeBet(spot))
  delete choices.dataset.indices
  choices.hidden = false
  picker.style.setProperty('--chip-ink', playerColors[chairOf(gameState.viewer)])
  picker.hidden = false
  takeCard(button, from)
  syncPicker(tokens)
}
function initPicker() {
  new ResizeObserver(() => {
    if (!betFlight) return
    const rect = landing.getBoundingClientRect()
    const prev = betFlight.lastBox
    if (prev && ['left', 'top', 'width', 'height'].some((k) => Math.abs(prev[k] - rect[k]) > 0.5))
      landCard(false)
    betFlight.lastBox = rect
  }).observe(landing)
}

export {
  betFlight,
  betTarget,
  chooseToken,
  describeBet,
  dismissPicker,
  initPicker,
  movingChips,
  syncPicker,
  syncRivalChips,
}
