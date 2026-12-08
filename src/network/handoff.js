import { isLeader, members, session } from './session.js'
import { post, randomId } from './transport.js'
import { renderHallAction } from '../ui/lobby.js'

// Confirm the target browser is responsive before asking the relay to switch hosts.
const handoffState = { hostRequest: null }
function canReceive(id) {
  return (
    isLeader() &&
    !session.room.playing &&
    id !== session.me &&
    members().some((p) => p.id === id && p.online && !p.bot)
  )
}
function requestHost(id) {
  const nonce = randomId()
  handoffState.hostRequest = { id, nonce }
  if (!session.room.playing) renderHallAction()
  handoffState.hostRequest.timeout = setTimeout(() => cancelHostRequest(), 3500)
  if (!post({ kind: 'host-probe', nonce }, id)) cancelHostRequest()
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
  if (!post({ kind: 'transfer', to: id })) cancelHostRequest()
}
export { canReceive, cancelHostRequest, commitHost, handoffState, requestHost }
