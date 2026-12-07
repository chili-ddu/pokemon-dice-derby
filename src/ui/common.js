import { vipCatalog } from '../data/trainers.js'
import { gameState } from '../game/state.js'
import { locale, ui } from '../locales/language.js'
import { mySeat, session } from '../network/session.js'
import { element } from './dom.js'
import { betBoardReadOnly } from './layout.js'
import { botDisplayName } from './lobby.js'

// Localize spoken labels while keeping the same ordinal chips in every view.
function setOrdinal(node, rank, tied = false) {
  const label = locale.english
    ? rank
      ? (tied ? 'Tied ' : '') + rank + (['', 'st', 'nd', 'rd'][rank] || 'th')
      : 'Before start'
    : rank
      ? (tied ? '공동 ' : '') + rank + '위'
      : '출발 전'
  if (node.classList.contains('ordinal') && node.title === label) return node
  node.classList.add('ordinal')
  node.dataset.rank = rank || ''
  node.textContent = rank ? rank + (['', 'st', 'nd', 'rd'][rank] || 'th') : '–'
  node.title = label
  node.setAttribute('aria-label', label)
  return node
}
function ordinal(rank, tied = false) {
  return setOrdinal(element('span'), rank, tied)
}
function rankedText(node, text) {
  // Saved settlement lines may still contain the former decimal metre labels.
  text = text.replace(/(\d+\.\d+)m/g, (_, n) => Math.round(Number(n)) + 'm')
  const parts = text.split(/([1-9](?:·[1-9])*)위/g)
  if (parts.length === 1) {
    node.textContent = text
    return node
  }
  node.replaceChildren()
  parts.forEach((part, i) => {
    if (!part) return
    if (i % 2 === 0) {
      node.append(part)
      return
    }
    const group = element('span', undefined, 'ordinal-group')
    for (const n of part.split('·')) group.append(ordinal(Number(n)))
    node.append(group)
  })
  return node
}
function renderRankHeadings() {
  const headings = locale.english
    ? ['Place', '3위 or up', '2위 or up', '1위']
    : ['순위', '3위 이내', '2위 이내', '1위']
  document.querySelectorAll('.rank-heading>span').forEach((node, i) => rankedText(node, headings[i]))
}
const playerColors = [
  '#146956',
  '#295bb1',
  '#b7373c',
  '#7446a6',
  '#a84d0f',
  '#10778a',
  '#a43172',
  '#414951',
  '#746021',
]
function participant(id) {
  return session.room?.seats[id] ? botDisplayName(session.room.seats[id]) : ui('참가자')
}
function availableTokens() {
  if (!session.connected || mySeat() < 0 || betBoardReadOnly()) return []
  return unspentTokens(gameState.viewer)
}
// Reading a hand never changes the active bettor or grants betting access.
// Bonus chips are issued in card order. Use their original positions even after
// spending one, so same-value white and black cards also work in older saves.
function decorateToken(chip, player, index) {
  const p = gameState.match.players[player],
    token = p.tokens[index]
  if (!token.bonus) return token.value + (locale.english ? ' chip' : ' 칩')
  const order = p.tokens.slice(0, index).filter((t) => t.bonus).length
  const card = vipCatalog[gameState.match.effects(p, 'extra')[order]]
  chip.classList.add(chip.matches('button') ? 'extra' : 'bonus')
  if (card) chip.dataset.vip = card.color
  if (locale.english)
    return (card?.color === '검정' ? 'Black' : 'White') + ' extra ' + token.value + ' chip'
  return (card ? card.color + ' ' : '') + '추가 ' + token.value + ' 칩'
}
function unspentTokens(i) {
  const spent = new Set(gameState.match.bets.filter((b) => b.player === i).map((b) => b.token))
  return gameState.match.players[i].tokens
    .map((token, index) => ({ token, index }))
    .filter((t) => !spent.has(t.index))
}
function initCommon() {
  renderRankHeadings()
}

export {
  availableTokens,
  decorateToken,
  initCommon,
  ordinal,
  participant,
  playerColors,
  rankedText,
  renderRankHeadings,
  setOrdinal,
  unspentTokens,
}
