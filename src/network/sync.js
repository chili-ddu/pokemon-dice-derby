import { buildPatch } from './patch.ts'
import { isLeader, session } from './session.js'
import { transport } from './transport.js'
import { checkpoint } from '../storage/profile.js'
import { assignChairs, onlineHint, renderHall } from '../ui/lobby.js'

// A full state starts each connection and round. Reliable, ordered channels
// can then share one patch per revision, including spectators eligible to host.
const maxPeople = 24
function sendText(c, text) {
  if (!c?.open) return false
  try {
    c.send(text)
    return true
  } catch {
    return false
  }
}
function post(c, payload) {
  return sendText(c, JSON.stringify(payload))
}
function multicast(payload) {
  const text = JSON.stringify(payload)
  for (const c of transport.links.values()) sendText(c, text)
}
function sendFullState(c, text) {
  c.needsState = !sendText(
    c,
    text ?? JSON.stringify({ kind: 'state', room: session.room, sentAt: Date.now() }),
  )
}
function congested(c) {
  return c.bufferSize > 0 || c.dataChannel?.bufferedAmount > 256 * 1024
}
function broadcast() {
  if (!isLeader()) return
  if (!session.room.playing) assignChairs()
  session.room.revision++
  checkpoint()
  const patch = buildPatch(session.room)
  let full
  for (const c of transport.links.values()) {
    // Skip stale frames for a slow peer, then catch it up from a fresh snapshot.
    if (congested(c)) {
      c.needsState = true
      continue
    }
    if (patch && c.usePatches && !c.needsState) c.needsState = !sendText(c, patch)
    else
      sendFullState(c, (full ??= JSON.stringify({ kind: 'state', room: session.room, sentAt: Date.now() })))
  }
  if (!session.room.playing) renderHall()
  else onlineHint()
}

export { broadcast, congested, maxPeople, multicast, post, sendFullState }
