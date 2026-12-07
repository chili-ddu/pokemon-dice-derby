import { memKey, roomKey } from './keys.ts'
import { putStore, readStore, removeStored } from './store.ts'
import { entrants } from '../data/entrants.js'
import { session } from '../network/session.js'
import { digest, grace, randomId, transport } from '../network/transport.js'
import { resumeLifetime } from './limits.js'
import { nick } from '../ui/elements.js'

function remember() {
  putStore('sessionStorage', memKey, transport.identity)
  if (transport.identity.primary) putStore('localStorage', memKey, transport.identity)
}
const defaultNickname = 'Guest'
function initialNickname(info, id) {
  const saved = safeName(info.name)
  if (!saved) return defaultNickname
  // Older saves had no flag. Only migrate the exact generated name for this ID.
  if (info.customName == null) {
    const n = parseInt(id.slice(0, 6), 16)
    if (saved === entrants[n % 9][2][0][2] + String((n % 90) + 10)) return defaultNickname
  }
  return saved
}
async function setIdentity() {
  let info = readStore('sessionStorage', memKey) || readStore('localStorage', memKey)
  if (!info?.ticket) info = { ticket: randomId(), primary: true }
  if (navigator.locks) {
    const acquired = await new Promise((resolve) =>
      navigator.locks
        .request(roomKey + info.ticket, { ifAvailable: true }, (lock) => {
          resolve(!!lock)
          if (lock)
            return new Promise((done) => window.addEventListener('pagehide', () => done(), { once: true }))
        })
        .catch(() => resolve(false)),
    )
    if (!acquired) info = { ticket: randomId(), primary: false, bookId: randomId() }
  } else if (!readStore('sessionStorage', memKey)) info = { ticket: randomId(), primary: false }
  session.me = await digest(info.ticket)
  const name = initialNickname(info, session.me)
  transport.identity = { ...info, name, customName: info.customName ?? name !== defaultNickname }
  nick.value = transport.identity.name
  remember()
}
// A lobby reservation lasts five seconds. An unfinished tournament can resume for 30 minutes.
function recoveryWindow(state) {
  return state?.playing && state.game ? resumeLifetime : grace
}
function readCheckpoint(now = Date.now()) {
  const saved = readStore('sessionStorage', roomKey)
  if (!saved) return null
  if (
    saved.id === session.me &&
    saved.room &&
    Number.isFinite(saved.at) &&
    saved.at <= now &&
    now - saved.at < recoveryWindow(saved.room)
  )
    return saved
  removeStored('sessionStorage', roomKey)
  return null
}
function checkpoint() {
  if (!session.room || !session.me) return
  putStore('sessionStorage', roomKey, { at: Date.now(), id: session.me, room: session.room })
}

function safeName(name) {
  return String(name ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim()
    .slice(0, 10)
}

export { checkpoint, defaultNickname, readCheckpoint, remember, safeName, setIdentity }
