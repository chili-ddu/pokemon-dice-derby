import { buildPatch } from './patch.ts'
import { isLeader, session } from './session.js'
import { sendText } from './transport.js'
import { assignChairs, onlineHint, renderHall } from '../ui/lobby.js'

// One upstream frame per revision, even with a full audience.
function broadcast() {
  if (!isLeader()) return
  if (!session.room.playing) assignChairs()
  session.room.revision++
  sendText(
    buildPatch(session.room) ?? JSON.stringify({ kind: 'state', room: session.room, sentAt: Date.now() }),
  )
  if (!session.room.playing) renderHall()
  else onlineHint()
}
export { broadcast }
