import { isLeader, members, session } from './session.js'
import { post } from './transport.js'

function canReceive(id) {
  return (
    isLeader() &&
    !session.room.playing &&
    id !== session.me &&
    members().some((p) => p.id === id && p.online && !p.bot)
  )
}
function requestHost(id) {
  if (canReceive(id)) post({ kind: 'transfer', to: id })
}
export { canReceive, requestHost }
