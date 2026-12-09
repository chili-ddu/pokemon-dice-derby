import { reportGameplay } from '../analytics/gameplay.js'
import { gamePath, setRoomScope } from '../storage/keys.ts'
import { armBell } from '../audio/sound.js'
import { BettingMatch } from '../game/betting.js'
import { startRound } from '../game/race.js'
import { gameState } from '../game/state.js'
import { locale, ui } from '../locales/language.js'
import { mirrorGame } from './mirror.js'
import { applyPatch } from './patch.ts'
import { connection, mySeat, myself, queueAt, session } from './session.js'
import { digest, post, transport } from './transport.js'
import { creationChallenge } from './turnstile.js'
import { readBook } from '../storage/book.js'
import { invitationUrl, joinTimeoutMs, parseInvitation, recoveryMs, roomAddress } from './invite.ts'
import { setupInviteLink, showEntryError, waitForCreate } from '../ui/invite.js'
import { setIdentity } from '../storage/profile.js'
import { recordState } from '../storage/records.js'
import { persistChat, restoreChatHistory, showChat } from '../ui/chat.js'
import { byId, modal, spotList } from '../ui/elements.js'
import { boards } from '../ui/layout.js'
import { bootScreen } from '../ui/boot.ts'
import { haltView, renderHall, showLobby } from '../ui/lobby.js'
import { dismissPicker } from '../ui/picker.js'
import { receiveStats } from '../ui/records.js'

function statusMessage(text) {
  connection.netMessage = text
  if (bootScreen.isConnected) byId('bootStatus').textContent = text
  if (document.body.classList.contains('inHall')) renderHall()
  else spotList.inert = true
}

const local = import.meta.env.DEV || ['localhost', '127.0.0.1'].includes(location.hostname)
const endpoint = local
  ? 'ws://127.0.0.1:8787/v1/socket'
  : 'wss://dice-derby.chili-ddu.workers.dev/v1/socket'
let challenge,
  token,
  proof,
  entryTimer,
  retryTimer,
  lastBeat,
  pingAt = 0,
  attempts = 0,
  awaitingState = false

function stopSocket() {
  clearTimeout(retryTimer)
  const socket = transport.socket
  transport.socket = null
  session.hosting = session.connected = false
  socket?.close()
}
function fail(message) {
  clearTimeout(entryTimer)
  if (session.room?.playing) haltView()
  modal.close()
  stopSocket()
  showEntryError(message)
}
function deadline(ms) {
  clearTimeout(entryTimer)
  entryTimer = setTimeout(
    () => fail(token ? '방이 닫혔거나 연결할 수 없어.' : '방을 만들 수 없어. 다시 시도해 줘.'),
    ms,
  )
}
function pause() {
  if (session.connected) {
    if (session.room.playing) {
      haltView()
      connection.shownGame = ''
    }
    deadline(recoveryMs)
  }
  session.hosting = session.connected = false
  boards.inert = true
  statusMessage(ui('서버 연결 확인 중…'))
}
function reconnect() {
  if (connection.leaving) return
  pause()
  stopSocket()
  retryTimer = setTimeout(connect, Math.min(3500, 350 * 2 ** attempts++) + Math.random() * 200)
}
function ready(leader) {
  clearTimeout(entryTimer)
  attempts = 0
  awaitingState = false
  session.hosting = leader
  session.connected = true
  boards.inert = false
  spotList.inert = false
}
function follow(d) {
  if (d.kind === 'patch') {
    const next = applyPatch(session.room, d)
    if (!next) {
      if (!awaitingState) post({ kind: 'resync' })
      awaitingState = true
      return
    }
    d.room = next
  }
  const hadSeat = mySeat() >= 0
  session.room = d.room
  if (!myself()) return
  if (session.room.game?.table.stageUntil && d.sentAt)
    session.room.game.table.stageUntil += Date.now() - d.sentAt
  ready(session.room.owner === session.me)
  if (hadSeat && queueAt() >= 0) {
    dismissPicker()
    modal.close()
  }
  if (session.room.playing) {
    mirrorGame(d.sentAt)
    reportGameplay(session.room, mySeat())
  } else showLobby()
}
async function receive(socket, d) {
  lastBeat = Date.now()
  pingAt = 0
  if (d.kind === 'capacity') return fail('현재 방 10개가 모두 사용 중이야. 잠시 후 다시 시도해 줘.')
  if (d.kind === 'rate-limit') return fail('요청이 너무 많아. 잠시 후 다시 시도해 줘.')
  if (d.kind === 'verification') return fail('보안 확인을 완료하지 못했어. 다시 시도해 줘.')
  if (d.kind === 'expired') return fail('10분 동안 활동이 없어 방이 닫혔어.')
  if (d.kind === 'superseded') return fail('다른 곳에서 접속해 이전 연결이 종료됐어.')
  if (d.kind === 'replaced') return fail('같은 네트워크에서 새 방을 만들어 이전 접속이 종료됐어.')
  if (d.kind === 'closed') return fail('방이 닫혔거나 연결할 수 없어.')
  if (d.kind === 'full') {
    fail('접속 인원 24명이 다 찼어. 잠시 후 다시 시도해 줘.')
    bootScreen.querySelector('strong').textContent = locale.english ? 'FULL' : '정원 마감'
    return
  }
  if (d.kind === 'welcome') {
    if (d.token) {
      token = d.token
      history.pushState(null, '', invitationUrl(location.href, token))
      document.body.classList.remove('atHome', 'creating')
    }
    session.me = d.id
    const alias = await roomAddress(location.origin, gamePath, token)
    if (transport.socket !== socket) return
    setRoomScope(alias)
    setupInviteLink(invitationUrl(location.href, token))
    if (!session.room) restoreChatHistory()
    return
  }
  if (d.kind === 'state' || d.kind === 'patch') follow(d)
  else if (d.kind === 'chat') showChat(d)
  else if (d.kind === 'stats-request' || d.kind === 'stats-reply') receiveStats(d)
}
function connect() {
  if (connection.leaving) return
  const name = Array.from(new TextEncoder().encode(transport.identity.name), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
  const protocols = ['derby', token || 'create', proof, name]
  if (!token && challenge) protocols.push(challenge)
  challenge = undefined
  const socket = new WebSocket(endpoint, protocols)
  transport.socket = socket
  lastBeat = Date.now()
  pingAt = 0
  // Serialize the asynchronous welcome and following frames from this socket.
  let next = Promise.resolve()
  socket.onmessage = (e) => {
    next = next
      .then(() => {
        if (socket === transport.socket) return receive(socket, JSON.parse(e.data))
      })
      .catch((error) => {
        console.error('Room sync failed', error)
        if (socket === transport.socket) reconnect()
      })
  }
  socket.onclose = (e) => {
    if (socket !== transport.socket) return
    if (e.code === 4004) fail('10분 동안 활동이 없어 방이 닫혔어.')
    else if (e.code === 4001) fail('다른 곳에서 접속해 이전 연결이 종료됐어.')
    else if (e.code === 4003) fail('방이 닫혔거나 연결할 수 없어.')
    else if (!token) fail('방을 만들 수 없어. 다시 시도해 줘.')
    else reconnect()
  }
}
function service() {
  if (connection.leaving || !transport.socket) return
  const now = Date.now()
  // Background tabs can wake minutes later. Probe before deciding the link has died.
  if (pingAt && now - pingAt > 10000) return reconnect()
  if (!pingAt && now - lastBeat > 20000 && post({ kind: 'ping' })) pingAt = now
}
async function openStadium() {
  gameState.match = new BettingMatch(1)
  startRound()
  renderHall()
  try {
    if (!window.WebSocket || !crypto.subtle)
      return showEntryError('온라인 경기는 HTTPS와 WebSocket이 필요해.')
    await setIdentity()
    try {
      readBook()
    } catch {
      recordState.recordError = true
    }
    const route = parseInvitation(location.hash)
    window.addEventListener('hashchange', () => location.reload())
    if (route.kind === 'invalid') return showEntryError('초대 링크가 올바르지 않아.')
    if (route.kind === 'home') {
      const create = waitForCreate()
      showLobby()
      await create
      if (!local) {
        try {
          challenge = await creationChallenge()
        } catch {
          return fail('보안 확인을 완료하지 못했어. 다시 시도해 줘.')
        }
      }
    } else {
      token = route.token
      statusMessage(ui('초대받은 방에 연결 중…'))
    }
    armBell(false)
    proof = await digest('derby-relay-v1:' + transport.identity.ticket)
    deadline(joinTimeoutMs)
    connect()
    setInterval(service, 1000)
    setInterval(() => {
      if (!session.connected) return
      persistChat()
    }, 30000)
    window.addEventListener('pagehide', () => {
      connection.leaving = true
      clearTimeout(entryTimer)
      if (session.room?.playing) haltView()
      stopSocket()
    })
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) location.reload()
    })
    document.addEventListener('visibilitychange', () => {
      persistChat()
      if (!document.hidden && post({ kind: 'ping' })) pingAt = Date.now()
    })
  } catch (error) {
    console.error('Room setup failed', error)
    fail(token ? '방이 닫혔거나 연결할 수 없어.' : '방을 만들 수 없어. 다시 시도해 줘.')
  }
}
export { openStadium }
