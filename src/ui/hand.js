import { gameState } from '../game/state.js'
import { locale, ui } from '../locales/language.js'
import { mySeat, session } from '../network/session.js'
import { reduce } from '../stadium/track.js'
import { decorateToken, participant, playerColors, unspentTokens } from './common.js'
import { openDialog } from './dialog.js'
import { control, element } from './dom.js'
import { body, byId, spotList } from './elements.js'
import { boardFlights, boards, trayState } from './layout.js'
import { chairOf, displaySeats, markBotName } from './lobby.js'
import { betFlight, movingChips } from './picker.js'
import { drawVip, showOwnedVip, vipTitle } from './trainers.js'
import { viewport } from './viewport.js'

function miniVip(id, pick) {
  const tile = element('span', undefined, 'vip-mini')
  tile.setAttribute('aria-hidden', 'true')
  tile.append(drawVip(element('span'), id, pick))
  return tile
}
function fillChipStack(stack, player) {
  const hand = unspentTokens(player)
  const split = hand.length > 3 ? Math.floor(hand.length / 2) : 0
  stack.replaceChildren(
    ...hand.map(({ index, token }, i) => {
      const slot = element('span', undefined, 'stack-disc')
      const top = i < split,
        cols = top ? split : hand.length - split
      const stagger = split && split === cols && cols < 4 ? (top ? -0.2 : 0.2) : 0
      slot.style.setProperty('--cols', cols)
      slot.style.setProperty('--offset', (top ? i : i - split) - (cols - 1) / 2 + stagger)
      slot.style.setProperty('--y', !split ? '48%' : top ? '31%' : '66%')
      slot.dataset.token = index
      if (player !== mySeat() || !movingChips.has(String(index))) {
        const disc = element('span', token.value, 'placed-chip')
        decorateToken(disc, player, index)
        slot.append(disc)
      }
      return slot
    }),
  )
}
function inspectHand(i) {
  const player = gameState.match.players[i]
  openDialog(participant(i))
  if (i === mySeat()) byId('dialogTitle').append(element('span', ui('나'), 'self-badge'))
  if (player.bot) markBotName(byId('dialogTitle'))
  const row = element('div', undefined, 'hand-chips')
  row.dataset.player = i
  row.style.setProperty('--player', playerColors[chairOf(i)])
  body.append(row)
  renderHandChips(row)
  if (!player.cards.length) return
  body.append(
    element(
      'h3',
      locale.english
        ? 'Trainer cards (' + player.cards.length + ')'
        : '보유 트레이너 카드 ' + player.cards.length + '장',
      'hand-title',
    ),
  )
  showOwnedVip(player)
  body.lastElementChild.classList.add('inspect')
}
function renderHandChips(row) {
  const i = Number(row.dataset.player),
    tokens = unspentTokens(i)
  const key = JSON.stringify(tokens)
  if (row.dataset.tokens === key) return
  row.dataset.tokens = key
  row.setAttribute('role', 'group')
  row.setAttribute(
    'aria-label',
    locale.english ? tokens.length + ' chips left' : '남은 칩 ' + tokens.length + '개',
  )
  row.style.setProperty('--count', tokens.length)
  row.replaceChildren(
    ...tokens.map(({ token, index }) => {
      const chip = element('span', token.value, 'placed-chip')
      chip.setAttribute('role', 'img')
      chip.setAttribute('aria-label', decorateToken(chip, i, index))
      return chip
    }),
  )
}
// Read each departing chip before rebuilding its hand. A snapshot loaded mid-race
// has no matching chip in the old hand and must not replay earlier bets.
function stopBoardFlights(card) {
  for (const finish of boardFlights) if (!card || card.contains(finish.hole)) finish()
}
// Keep horizontal momentum through the apex. Only the bounce changes direction on impact.
function handArc(from, to, impact, raised = false, visible = true) {
  const dx = (from.left + from.width / 2 - to.left - to.width / 2) / viewport.gameScale
  const dy = (from.top + from.height / 2 - to.top - to.height / 2) / viewport.gameScale
  const scale = from.width / to.width,
    tilt = to.height / to.width
  const lift = raised ? Math.min(125, 78 + Math.abs(dy) * 0.25) : Math.min(74, 28 + Math.abs(dy) * 0.14)
  const frames = []
  for (let i = 0; i <= 24; i++) {
    const t = i / 24,
      arc = 4 * t * (1 - t),
      x = dx * (1 - t),
      y = dy * (1 - t) - lift * arc
    const size = scale + (1 - scale) * t + arc * (raised ? 0.23 : 0.39)
    const angle = raised ? -14 * arc : 0
    const h = size * (1 + (tilt - 1) * t * t)
    frames.push({
      offset: impact * t,
      opacity: visible ? 1 : Math.min(1, (1 - t) * 3),
      transform:
        'translate(' + x + 'px,' + y + 'px) rotate(' + angle + 'deg) scale(' + size + ',' + h + ')',
    })
  }
  return frames
}
function flyBoardChips(moves) {
  if (!moves.length) return
  const base = boards.getBoundingClientRect(),
    view = spotList.getBoundingClientRect()
  for (const { bet, disc, from, hole } of moves) {
    if (!hole || betFlight?.card.contains(hole)) continue
    const box = hole.getBoundingClientRect()
    if (!box.width || !view.height) continue
    const y = box.top + box.height / 2
    const visible = y >= view.top && y <= view.bottom
    const to = visible
      ? box
      : {
          left: box.left,
          width: box.width,
          height: box.height,
          top: (y < view.top ? view.top : view.bottom) - box.height / 2,
        }
    disc.classList.add('board-flight')
    disc.setAttribute('aria-hidden', 'true')
    disc.style.setProperty('--player', playerColors[chairOf(bet.player)])
    disc.style.left = (to.left - base.left) / viewport.gameScale + 'px'
    disc.style.top = (to.top - base.top) / viewport.gameScale + 'px'
    boards.append(disc)
    const placed = hole.dataset.player === String(bet.player) ? hole.firstElementChild : null
    const cover = placed?.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 450, fill: 'both' })
    const jump = disc.animate(
      [
        ...handArc(from, to, 0.74, false, visible),
        {
          transform: 'translateY(0) scale(1.06,.94)',
          opacity: visible ? 1 : 0,
          offset: 0.78,
          easing: 'ease-out',
        },
        { transform: 'translateY(-5px)', opacity: visible ? 1 : 0, offset: 0.88, easing: 'ease-in' },
        { transform: 'none', opacity: visible ? 1 : 0 },
      ],
      { duration: 450, fill: 'both' },
    )
    const finish = () => {
      jump.onfinish = null
      cover?.cancel()
      disc.remove()
      boardFlights.delete(finish)
    }
    finish.hole = hole
    boardFlights.add(finish)
    jump.onfinish = finish
  }
}
function paintChipCounts() {
  const strip = byId('chipCounts')
  strip.hidden = !session.room?.playing
  if (strip.hidden) return []
  const moves = []
  const remaining = gameState.match.players.map((p) => p.tokens.length)
  for (const bet of gameState.match.bets) remaining[bet.player]--
  const mine = mySeat()
  const seatOrder = displaySeats().map((s) => s.index)
  const key = JSON.stringify([
    session.room.gameId,
    mine,
    gameState.match.round,
    locale.english,
    seatOrder.map((i) => [chairOf(i), participant(i), gameState.match.players[i].cards]),
  ])
  if (strip.dataset.roster !== key) {
    stopBoardFlights()
    strip.dataset.roster = key
    strip.style.setProperty('--columns', Math.min(4, seatOrder.length))
    strip.replaceChildren(
      ...seatOrder.map((i) => {
        const chip = element('span', undefined, 'chip-stack')
        chip.setAttribute('aria-hidden', 'true')
        const button = control(undefined, () => inspectHand(i))
        button.style.setProperty('--player', playerColors[chairOf(i)])
        button.classList.toggle('mine', i === mine)
        button.setAttribute('aria-haspopup', 'dialog')
        button.append(chip)
        const cards = gameState.match.players[i].cards
        if (cards.length) {
          const hand = element('span', undefined, 'vip-hand')
          hand.append(...cards.map(miniVip))
          button.append(hand)
        }
        return button
      }),
    )
  } else if (
    !reduce.matches &&
    (viewport.splitView || trayState.trayStep !== 2) &&
    !document.hidden &&
    gameState.match.phase === 'running'
  ) {
    seatOrder.forEach((i, pos) => {
      const stack = strip.children[pos].firstElementChild
      if (i === mine || stack.childElementCount <= remaining[i]) return
      for (const bet of gameState.match.bets) {
        if (bet.player !== i) continue
        const disc = stack.querySelector('[data-token="' + bet.token + '"]>.placed-chip')
        if (!disc) continue
        const from = disc.getBoundingClientRect()
        const hole = spotList.querySelector('.spot[data-spot="' + bet.spot + '"] .token-seat')
        if (from.width && hole) moves.push({ bet, disc, from, hole })
      }
    })
  }
  seatOrder.forEach((i, pos) => {
    const button = strip.children[pos]
    const label = participant(i) + (i === mine ? (locale.english ? ' (Me)' : ' (나)') : '')
    if (button.title === label && button.firstElementChild.childElementCount === remaining[i]) return
    fillChipStack(button.firstElementChild, i)
    button.title = label
    const titles = gameState.match.players[i].cards.map(vipTitle)
    const detail =
      label +
      (locale.english ? ' · ' + remaining[i] + ' chips left' : ' · 남은 칩 ' + remaining[i] + '개 보기')
    button.setAttribute(
      'aria-label',
      titles.length
        ? detail + (locale.english ? ' · Trainer cards · ' : ' · 트레이너 카드 보기 · ') + titles.join(', ')
        : detail,
    )
  })
  return moves
}
function initHand() {
  spotList.addEventListener('scroll', () => stopBoardFlights(), { passive: true })
  window.addEventListener('resize', () => stopBoardFlights())
}

export { flyBoardChips, handArc, initHand, paintChipCounts, renderHandChips, stopBoardFlights }
