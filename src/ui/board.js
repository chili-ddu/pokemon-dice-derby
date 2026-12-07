import { outcome, pastBetLine } from '../game/rules.ts'
import { energyImages, portraits, teamWalks } from '../assets/sprites.js'
import { bellContext, playEffect, ringBetBell } from '../audio/sound.js'
import { entrants, laneColors, teams } from '../data/entrants.js'
import { rocketEnglish } from '../game/markets.js'
import { raceState } from '../game/raceState.js'
import { gameState } from '../game/state.js'
import { locale, ui } from '../locales/language.js'
import { mySeat, session } from '../network/session.js'
import { formAt, lanes, liveProfile, liveRank } from '../stadium/runners.js'
import { betSign, creditedMetres, reduce } from '../stadium/track.js'
import {
  availableTokens,
  decorateToken,
  participant,
  playerColors,
  rankedText,
  setOrdinal,
} from './common.js'
import { animateStrip, control, element } from './dom.js'
import { body, byId, choices, modal, picker, raceRound, rankList, spotList } from './elements.js'
import { flyBoardChips, paintChipCounts, renderHandChips, stopBoardFlights } from './hand.js'
import { betBoardReadOnly, boards, setTrayStep, trayState } from './layout.js'
import { chairOf, onlineHint } from './lobby.js'
import {
  betFlight,
  betTarget,
  chooseToken,
  describeBet,
  dismissPicker,
  syncPicker,
  syncRivalChips,
} from './picker.js'
import { viewport } from './viewport.js'

function betTerms(s) {
  return [
    element('span', s.mult + '×', 'payout'),
    element('span', String(s.loss), s.loss ? 'penalty' : 'penalty free'),
  ]
}
function betButton(s, css) {
  const el = control(
    '',
    (e) => {
      chooseToken(s, el)
      if (!e.detail && !picker.hidden) choices.firstElementChild?.focus({ preventScroll: true })
    },
    css,
  )
  el.setAttribute('aria-controls', 'tokenPicker')
  el.setAttribute('aria-expanded', 'false')
  el.dataset.spot = s.id
  return el
}
function spotControl(s) {
  const el = s.tab === 'exotic' ? element('span', undefined, 'spot') : betButton(s, 'spot')
  if (s.tab === 'exotic') {
    el.dataset.spot = s.id
    el.setAttribute('aria-hidden', 'true')
  }
  if (s.limit) el.dataset.limit = s.limit
  const pad = element('span', undefined, 'bet-pad')
  const seat = element('span', undefined, 'token-seat')
  pad.append(seat)
  el.append(pad)
  if (s.tab !== 'exotic') {
    const [payout, penalty] = betTerms(s)
    pad.append(payout)
    el.append(penalty)
  }
  return el
}
function placedChip(bet) {
  const token = gameState.match.players[bet.player].tokens[bet.token]
  const chip = element('span', token.value, 'placed-chip')
  chip.style.setProperty('--player', playerColors[chairOf(bet.player)])
  chip.title = participant(bet.player) + ' · ' + decorateToken(chip, bet.player, bet.token)
  return chip
}
function refreshSpot(el, tokens) {
  const s = gameState.match.slots.get(el.dataset.spot)
  const occupants = gameState.match.occupants(s)
  const seat = el.querySelector('.token-seat')
  const visible = occupants.find((b) => b.player === gameState.viewer) ?? occupants[0]
  seat.classList.toggle('open', !visible)
  if (visible && seat.dataset.player !== String(visible.player)) {
    seat.replaceChildren(placedChip(visible))
    seat.dataset.player = visible.player
  }
  if (s.tab === 'exotic') return
  el.disabled = !tokens.some((t) => gameState.match.canPlace(gameState.viewer, t.index, s))
  const marks = occupants.map(
    (b) =>
      participant(b.player) +
      (locale.english ? ' chip ' : ' 토큰 ') +
      gameState.match.players[b.player].tokens[b.token].value,
  )
  if (marks.length > 1) el.title = marks.join(' · ')
  el.setAttribute(
    'aria-label',
    locale.english
      ? [describeBet(s).replace('5위', '5th'), s.mult + '×', 'Penalty ' + s.loss + 'pt', ...marks].join(
          ', ',
        )
      : [
          s.seat ? s.title + ' ' + s.seat + '번 자리' : s.title,
          s.mult + '배',
          '실패 ' + s.loss + 'pt',
          ...marks,
        ].join(', '),
  )
}
const cheerState = { cheeringLane: -1, cheerTimer: undefined }
function updateProfile(index) {
  const row = rankList.children[index]
  if (!row?.classList.contains('rank-bet')) return
  const lane = lanes[index]
  const [, id, name] = formAt(lane)
  const happy = cheerState.cheeringLane === index
  const image = row.querySelector('.portrait img')
  image.src = happy ? portraits[id].Happy : portraits[id].Normal
  image.alt = ui(name) + (happy ? (locale.english ? ' cheering' : ' 기쁨') : '')
  row.classList.toggle('celebrating', happy)
  const badge = row.querySelector('.step-count')
  badge.textContent = creditedMetres(lane.steps) + 'm'
  badge.setAttribute('aria-label', (locale.english ? 'Distance ' : '달린 거리 ') + badge.textContent)
}
function cheerFor(index) {
  clearTimeout(cheerState.cheerTimer)
  const previousLane = cheerState.cheeringLane
  cheerState.cheeringLane = index
  if (previousLane >= 0 && previousLane !== index) updateProfile(previousLane)
  updateProfile(index)
  cheerState.cheerTimer = setTimeout(() => {
    cheerState.cheeringLane = -1
    updateProfile(index)
  }, 1250)
}
function refreshRanks() {
  const steps = lanes.map((l) => l.steps)
  const { ranks } = outcome(steps)
  const started = steps.some((s) => s > 0)
  ranks.forEach((rank, i) => {
    const chip = rankList.children[i].querySelector('.lane-chip')
    const tied = ranks.indexOf(rank) !== ranks.lastIndexOf(rank)
    setOrdinal(chip, started ? rank : null, tied)
    if (i === raceState.previous && !liveProfile.hidden) setOrdinal(liveRank, started ? rank : null, tied)
  })
}
function addProfile(wrap) {
  const portrait = element('span', undefined, 'portrait')
  const chip = element('span', undefined, 'lane-chip')
  portrait.append(element('img'), chip, element('span', undefined, 'step-count'))
  wrap.firstChild.append(portrait)
}
function energyMark(team) {
  const icon = element('img', undefined, 'energy')
  icon.src = energyImages[team.energy]
  icon.alt = locale.english
    ? team.energy + ' Energy'
    : team.energy === 'Psychic'
      ? '초 에너지'
      : team.name + ' 팀'
  return icon
}
function matchupCard(s) {
  const card = spotControl(s),
    duel = element('span', undefined, 'duel')
  const opponent = s.right.length === 1 ? teamWalker(s.right[0]) : energyMark(teams[laneColors[s.right[0]]])
  duel.append(
    element('span', 'WIN', 'duel-win'),
    teamWalker(s.left),
    element('span', 'VS', 'duel-vs'),
    opponent,
  )
  card.prepend(duel)
  return card
}
function teamWalker(index) {
  const [, id, name] = formAt(lanes[index])
  const walker = element('span', undefined, 'walker')
  walker.dataset.member = index
  walker.setAttribute('role', 'img')
  walker.setAttribute('aria-label', ui(name))
  animateStrip(walker, teamWalks[id], index)
  return walker
}
function teamCard(s) {
  const card = spotControl(s),
    team = teams[s.color]
  card.style.setProperty('--team', team.ink)
  const roster = element('span', undefined, 'roster')
  entrants.forEach(([, color], i) => {
    if (color !== s.color) return
    roster.append(teamWalker(i))
  })
  const label = locale.english
    ? s.color === '검정'
      ? '5위 ↓'
      : ui(team.name)
    : s.color === '검정'
      ? '5위 이하'
      : team.name + ' 우승'
  const title = rankedText(element('span', undefined, 'team-name'), label)
  title.prepend(energyMark(team))
  card.prepend(title, roster)
  return card
}
function renderSpots() {
  stopBoardFlights()
  byId('props').replaceChildren(...gameState.match.spots.filter((s) => s.tab === 'prop').map(matchupCard))
  byId('teamCards').replaceChildren(...gameState.match.spots.filter((s) => s.tab === 'color').map(teamCard))
  rankList.replaceChildren(
    ...entrants.map(([label, color], i) => {
      const row = element('div', undefined, 'rank-bet')
      row.style.setProperty('--team', teams[color].ink)
      row.append(element('span', undefined, 'spot-name'))
      addProfile(row)
      const spots = gameState.match.spots
        .filter((s) => s.tab === 'rank' && s.lane === i)
        .sort((a, b) => b.limit - a.limit)
      row.append(...spots.map(spotControl))
      return row
    }),
  )
  lanes.forEach((_, i) => updateProfile(i))
  refreshRanks()
  const finishes = byId('finishes')
  finishes.replaceChildren(
    ...gameState.match.exotics.map((index) => {
      const spots = gameState.match.spots.filter((s) => s.exotic === index)
      const card = betButton(spots[0], 'finish-bet')
      const [payout, penalty] = betTerms(spots[0])
      card.setAttribute(
        'aria-label',
        locale.english
          ? rocketEnglish[index][1].replace(/([123])위/g, (_, n) => n + ['', 'st', 'nd', 'rd'][n]) +
              ' · ' +
              spots[0].mult +
              '× · Penalty ' +
              spots[0].loss +
              'pt'
          : spots[0].title + ' · ' + spots[0].mult + '배 · 벌점 ' + spots[0].loss + 'pt',
      )
      const heading = element('strong')
      heading.append(rankedText(element('span'), locale.english ? rocketEnglish[index][0] : spots[0].title))
      card.append(heading, payout, ...spots.map(spotControl), penalty)
      return card
    }),
  )
  while (finishes.childElementCount < 4) {
    const empty = element('div', undefined, 'finish-empty')
    empty.setAttribute('aria-hidden', 'true')
    finishes.append(empty)
  }
  spotList.scrollTop = 0
}
function raceLabel() {
  return 'RACE ' + gameState.match.round
}
function updateMarket() {
  const roundText = raceLabel()
  if (raceRound.textContent !== roundText) raceRound.textContent = roundText
  const closed = betBoardReadOnly()
  const label = closed
    ? 'CLOSED'
    : gameState.match.phase === 'running' && pastBetLine(gameState.match.steps) >= 2
      ? 'LAST BETS'
      : ''
  if (betSign.textContent !== label) {
    betSign.classList.toggle('closed', closed)
    betSign.textContent = label
    // Restored signs are silent. Late bettors still hear the common closing bell.
    if (label === 'LAST BETS' && !session.applying && !gameState.match.closed) ringBetBell('warning')
  }
}
function collapseAfterPicker() {
  trayState.swipe = null
  dismissPicker()
  // Return paths use the current board coordinates, including chips already on their way back.
  const returning = Array.from(
    boards.querySelectorAll(':scope > .travelling-card, :scope > .returning-chip'),
  ).flatMap((node) => node.getAnimations().map((animation) => animation.finished))
  const lower = () => {
    if (!viewport.splitView) setTrayStep(2, true, { autoClose: true })
  }
  if (!returning.length) {
    lower()
    return
  }
  const pending = (trayState.pendingCollapse = Promise.allSettled(returning))
  pending.then(() => {
    if (trayState.pendingCollapse === pending && betBoardReadOnly()) lower()
  })
}
// Do not replay old bets on reconnect. Stagger simultaneous chip impacts
// slightly so that a batch of bets still sounds like separate placements.
let heardBets = 0,
  nextChipAt = 0
function paintBets() {
  if (!session.applying && gameState.match.phase === 'running' && gameState.match.bets.length > heardBets) {
    const mine = mySeat()
    for (let i = heardBets; i < gameState.match.bets.length; i++) {
      const local = gameState.match.bets[i].player === mine
      const impact = reduce.matches ? 0 : local ? 0.39 : 0.34
      const now = bellContext?.currentTime ?? 0
      const delay = Math.max(impact, nextChipAt - now)
      if (playEffect(local ? 'chip' : 'other', local ? 0.8 : 0.76, delay)) nextChipAt = now + delay + 0.075
    }
  }
  if (session.applying || !gameState.match.bets.length) nextChipAt = 0
  heardBets = gameState.match.bets.length
  // Collapse once on close. Subsequent updates must respect a viewer who reopened the board.
  const readOnly = betBoardReadOnly()
  if (readOnly && !spotList.classList.contains('read-only')) collapseAfterPicker()
  spotList.classList.toggle('read-only', readOnly)
  const moves = paintChipCounts()
  const handChips = modal.open && body.querySelector('.hand-chips')
  if (handChips) renderHandChips(handChips)
  updateMarket()
  const tokens = availableTokens()
  spotList.querySelectorAll('.spot').forEach((el) => refreshSpot(el, tokens))
  for (const card of spotList.querySelectorAll('.finish-bet')) {
    const spot = gameState.match.slots.get(card.dataset.spot)
    card.disabled = !tokens.some((t) => betTarget(gameState.viewer, t.index, spot))
  }
  if (betFlight && !betFlight.claimed) {
    syncRivalChips(betFlight, moves)
    const { toss, card, drops } = betFlight
    const confirmed =
      toss && gameState.match.bets.some((b) => b.player === toss.player && b.token === toss.index)
    if (drops.size && card.disabled && !confirmed) {
      betFlight.claimed = true
      clearTimeout(toss?.timeout)
      for (const chip of choices.children) chip.disabled = true
    }
  }
  flyBoardChips(moves)
  syncPicker(tokens)
  if (session.room?.playing) onlineHint()
}

export {
  cheerFor,
  cheerState,
  energyMark,
  paintBets,
  placedChip,
  raceLabel,
  refreshRanks,
  renderSpots,
  updateMarket,
  updateProfile,
}
