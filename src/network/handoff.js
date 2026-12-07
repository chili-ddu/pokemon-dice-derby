import { ui } from '../locales/language.js'
import { adoptGame, publishGame } from './mirror.js'
import { lost, statusMessage } from './peer.js'
import { connection, isLeader, members, session } from './session.js'
import { broadcast, post } from './sync.js'
import { randomId, transport } from './transport.js'
import { modal } from '../ui/elements.js'
import { boards } from '../ui/layout.js'
import { haltView, renderHallAction, showLobby } from '../ui/lobby.js'

// A requested transfer keeps every seat. The former host becomes a guest.
// Only the coordinator can initiate a probe and only the selected channel
// can acknowledge it. A failed probe never stops a running race.
const handoffState = { hostRequest: null, swapTimer: 0 }
function canReceive(id) {
  return (
    isLeader() &&
    !session.room.playing &&
    !session.room.handoff &&
    id !== session.me &&
    transport.links.get(id)?.open &&
    members().some((p) => p.id === id && p.online && !p.bot)
  )
}
function requestHost(id) {
  const nonce = randomId()
  handoffState.hostRequest = { id, nonce }
  if (!session.room.playing) renderHallAction()
  handoffState.hostRequest.timeout = setTimeout(() => cancelHostRequest(), 3500)
  if (!post(transport.links.get(id), { kind: 'host-probe', nonce })) cancelHostRequest()
}
function cancelHostRequest() {
  if (!handoffState.hostRequest) return
  clearTimeout(handoffState.hostRequest.timeout)
  handoffState.hostRequest = null
  if (session.room && !session.room.playing) renderHallAction()
}
function commitHost(id, nonce) {
  if (
    !handoffState.hostRequest ||
    handoffState.hostRequest.id !== id ||
    handoffState.hostRequest.nonce !== nonce
  )
    return
  if (!canReceive(id)) {
    cancelHostRequest()
    return
  }
  cancelHostRequest()
  const transfer = {
    from: session.me,
    to: id,
    waiting: session.room.seats.filter((p) => !p.bot && p.online).map((p) => p.id),
  }
  session.room.handoff = transfer
  session.room.revision++
  const msg = { kind: 'transfer', room: session.room, sentAt: Date.now() }
  if (!post(transport.links.get(id), msg)) {
    delete session.room.handoff
    return
  }
  for (const [other, c] of transport.links) if (other !== id) post(c, msg)
  // Let reliable data channels flush before releasing the public Peer ID.
  lost()
}
function transferPause() {
  if (session.room.playing) haltView()
  connection.shownGame = ''
  modal.close()
  boards.inert = true
  statusMessage(ui('방장을 넘기는 중…'))
}
function finishTransfer() {
  if (!isLeader() || !session.room.handoff) return
  clearTimeout(handoffState.swapTimer)
  const { stageLeft } = session.room.handoff
  delete session.room.handoff
  boards.inert = false
  if (session.room.playing && session.room.game) {
    // The final results clock keeps ticking while peers reconnect.
    if (stageLeft != null && session.room.game.table.round !== 4)
      session.room.game.table.stageUntil = Date.now() + stageLeft
    adoptGame(session.room.game, true)
    publishGame()
  } else {
    showLobby()
    broadcast()
  }
}
function checkTransfer() {
  if (!session.room.handoff || !isLeader()) return
  if (session.room.handoff.waiting.every((id) => session.room.seats.some((p) => p.id === id && p.online)))
    finishTransfer()
  else broadcast()
}

export {
  canReceive,
  cancelHostRequest,
  checkTransfer,
  commitHost,
  finishTransfer,
  handoffState,
  requestHost,
  transferPause,
}
