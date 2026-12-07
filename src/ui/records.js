import { portraits } from '../assets/sprites.js'
import { locale, ui } from '../locales/language.js'
import { sendAction } from '../network/actions.js'
import { canReceive, handoffState, requestHost } from '../network/handoff.js'
import { members, mySeat, myself, session } from '../network/session.js'
import { post } from '../network/sync.js'
import { randomId, transport } from '../network/transport.js'
import { publicSummary, readBook, validSummary } from '../storage/book.js'
import { detailLimit } from '../storage/limits.js'
import { defaultNickname } from '../storage/profile.js'
import { ordinal } from './common.js'
import { info, openDialog } from './dialog.js'
import { control, element } from './dom.js'
import { actions, body, byId, modal, nick } from './elements.js'
import { crownPassPreview } from './host.js'
import { chairChip, nameNotice, seatChip } from './lobby.js'

function recordStats({ completed, wins, bets, hits, high }) {
  const stats = element('div', undefined, 'record-stats')
  for (const [title, value] of [
    [ui('완주'), completed + (locale.english ? '' : '회')],
    [ui('우승'), wins + (locale.english ? '' : '회')],
    [ui('적중률'), bets ? Math.round((hits * 100) / bets) + '%' : '–'],
    [ui('최고 점수'), completed ? high + 'pt' : '–'],
  ]) {
    const cell = element('div')
    cell.append(element('small', title), element('b', value))
    stats.append(cell)
  }
  return stats
}
// Keep only the summary on the current connection, outside saved game snapshots.
const peerSummaries = new WeakMap()
function cacheSummary(id, stats) {
  const c = transport.links.get(id)
  if (!c || !validSummary(stats)) return
  const { completed, wins, bets, hits, high } = stats
  peerSummaries.set(c, { completed, wins, bets, hits, high })
}
function relayStats(from, d) {
  if (typeof d.nonce !== 'string' || d.nonce.length !== 32 || from === d.to) return
  const target = members().find((p) => p.id === d.to && !p.bot && p.online)
  if (!target) return
  if (d.kind === 'stats-request') {
    const cached = peerSummaries.get(transport.links.get(target.id))
    if (cached) {
      const reply = { kind: 'stats-reply', nonce: d.nonce, from: target.id, stats: cached }
      if (from === session.me) receiveStats(reply)
      else post(transport.links.get(from), reply)
      return
    }
  } else cacheSummary(from, d.stats)
  const message = { kind: d.kind, nonce: d.nonce, from }
  if (d.kind === 'stats-reply') message.stats = validSummary(d.stats) ? d.stats : null
  if (target.id === session.me) receiveStats(message)
  else post(transport.links.get(target.id), message)
}
function receiveStats(d) {
  if (d.kind === 'stats-request') {
    sendAction({ kind: 'stats-reply', to: d.from, nonce: d.nonce, stats: publicSummary() })
    return
  }
  const box = body.querySelector('.opponent-stats')
  if (!modal.open || !box || box.dataset.nonce !== d.nonce || box.dataset.player !== d.from) return
  clearTimeout(box.waitForStats)
  box.replaceChildren()
  if (!validSummary(d.stats)) {
    box.textContent = ui('상대 브라우저에서 전적을 읽지 못했어.')
    return
  }
  box.append(recordStats(d.stats))
  if (!d.stats.completed) box.append(element('div', ui('아직 완주한 대회가 없어.'), 'record-empty'))
}
function addPassButton(id) {
  if (canReceive(id)) {
    const pass = control(
      undefined,
      () => {
        modal.close()
        if (handoffState.hostRequest || session.room?.handoff || !canReceive(id)) return
        requestHost(id)
      },
      'pass-button',
    )
    pass.setAttribute('aria-label', ui('방장 넘기기'))
    pass.title = ui('방장 넘기기')
    const badge = (seat) => (seat < 0 ? chairChip(8) : seatChip(seat))
    pass.append(crownPassPreview(badge(mySeat()), badge(session.room.seats.findIndex((p) => p.id === id))))
    actions.append(pass)
  }
}
function opponentDialog(id) {
  const player = members().find((p) => p.id === id)
  if (!player || player.bot) return
  const i = session.room.seats.indexOf(player)
  openDialog(player.name + (locale.english ? ' · Stats' : ' 전적'))
  if (i >= 0) byId('dialogTitle').prepend(seatChip(i))
  const box = element(
    'div',
    player.online ? ui('전적을 불러오는 중…') : ui('상대가 재접속 중이야.'),
    'opponent-stats',
  )
  body.append(box)
  addPassButton(id)
  if (!player.online) return
  const nonce = randomId()
  box.dataset.nonce = nonce
  box.dataset.player = id
  box.waitForStats = setTimeout(() => {
    if (!modal.open || !box.isConnected) return
    box.replaceChildren(
      element('p', ui('상대의 응답이 늦어지고 있어.')),
      control(ui('다시 시도'), () => opponentDialog(id)),
    )
  }, 5000)
  sendAction({ kind: 'stats-request', to: id, nonce })
}
function recordsDialog() {
  const inLobby = document.body.classList.contains('inHall')
  const editing = modal.open && !nick.form.hidden
  openDialog(ui('내 전적'))
  if (inLobby) {
    if (!editing) {
      nick.value = myself()?.name ?? transport.identity?.name ?? ''
      nameNotice.classList.remove('error')
      nameNotice.textContent =
        nick.value === defaultNickname ? ui('사용할 닉네임을 입력하고 변경을 눌러 줘.') : ''
    }
    nick.form.hidden = false
    nick.form.querySelector('button').disabled = !session.connected || !myself()
  }
  let book
  try {
    book = readBook()
  } catch {
    info(ui('브라우저 저장소를 열 수 없어. 저장 설정을 확인해 줘.'))
    return
  }
  const { recent: list, summary } = book,
    { bets, hits } = summary
  body.append(recordStats(summary))
  if (!list.length) {
    const empty = element('div', undefined, 'record-empty'),
      img = element('img')
    img.src = portraits[25].Happy
    img.alt = ''
    empty.append(
      img,
      element('b', ui('아직 완주한 대회가 없어.')),
      element('small', ui('4경기를 마치면 첫 전적이 여기에 남아.')),
    )
    body.append(empty)
  } else {
    const head = element('div', undefined, 'record-heading')
    head.append(
      element(
        'b',
        summary.completed > detailLimit
          ? locale.english
            ? 'Last ' + detailLimit + ' tournaments'
            : '최근 ' + detailLimit + '개 대회'
          : ui('대회 기록'),
      ),
      element(
        'small',
        bets
          ? locale.english
            ? hits + '/' + bets + ' hits'
            : '전체 ' + bets + '건 중 ' + hits + '건 적중'
          : ui('베팅 없음'),
      ),
    )
    body.append(head)
    let shown = 0
    const more = control(ui('더 보기'), appendPage, 'record-more')
    const entries = element('div')
    body.append(entries, more)
    function appendPage() {
      for (const item of list.slice(shown, shown + 10)) entries.append(resultDetail(item))
      shown += 10
      more.hidden = shown >= list.length
    }
    appendPage()
  }
}

function resultDetail(item) {
  const d = element('details', undefined, 'record-item'),
    summary = element('summary')
  const date = new Date(item.at)
  const pad = (n) => String(n).padStart(2, '0')
  const stamp =
    date.getFullYear() +
    '.' +
    pad(date.getMonth() + 1) +
    '.' +
    pad(date.getDate()) +
    ' ' +
    pad(date.getHours()) +
    ':' +
    pad(date.getMinutes())
  const tag =
    item.count === 1
      ? element('b', locale.english ? 'Solo' : '1인')
      : element('span', undefined, 'record-place')
  if (item.count !== 1)
    tag.append(item.tied ? (locale.english ? 'Tie' : '공동') : '', ordinal(item.rank, item.tied))
  const label = element('span', stamp)
  const bets = item.rounds.reduce((n, r) => n + r.bets, 0),
    hits = item.rounds.reduce((n, r) => n + r.hits, 0)
  label.append(
    element(
      'small',
      item.count +
        (locale.english ? ' players · ' : '명 · ') +
        (bets ? hits + '/' + bets + (locale.english ? ' hits' : ' 적중') : ui('베팅 없음')),
    ),
  )
  summary.append(tag, label, element('strong', item.total + 'pt'))
  d.append(summary)
  const grid = element('div', undefined, 'record-grid')
  for (const h of ['경주', '우승', '적중', '누적']) grid.append(element('small', ui(h)))
  for (const r of item.rounds) {
    const name = element('span'),
      pic = element('img')
    if (portraits[r.art]?.Happy) {
      pic.alt = ''
      pic.src = portraits[r.art].Happy
      name.append(pic)
    }
    name.append(document.createTextNode(ui(r.name)))
    grid.append(
      element('span', r.n),
      name,
      element('span', r.bets ? r.hits + '/' + r.bets : '–'),
      element('b', r.total + 'pt'),
    )
  }
  d.append(grid)
  if (item.rounds.length < 4) d.append(element('small', ui('기록을 시작한 경주부터 표시해.')))
  return d
}

export { cacheSummary, opponentDialog, peerSummaries, receiveStats, recordsDialog, relayStats }
