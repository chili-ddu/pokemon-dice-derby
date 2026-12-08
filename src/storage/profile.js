import { memKey } from './keys.ts'
import { putStore, readStore } from './store.ts'
import { entrants } from '../data/entrants.js'
import { session } from '../network/session.js'
import { digest, randomId, transport } from '../network/transport.js'
import { nick } from '../ui/elements.js'

function remember() {
  putStore('sessionStorage', memKey, transport.identity)
  putStore('localStorage', memKey, transport.identity)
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
  // Serialize first use only. An already open tab must not force a new identity.
  async function load() {
    const saved = readStore('localStorage', memKey) ?? readStore('sessionStorage', memKey)
    const info = saved?.ticket ? saved : { ticket: randomId() }
    session.me = await digest(info.ticket)
    const name = initialNickname(info, session.me)
    transport.identity = {
      ...info,
      name,
      primary: true,
      customName: info.customName ?? name !== defaultNickname,
    }
    nick.value = name
    remember()
  }
  if (!navigator.locks) return load()
  await navigator.locks.request(memKey + ':load', load).catch(load)
}

function safeName(name) {
  return String(name ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim()
    .slice(0, 10)
}

export { defaultNickname, remember, safeName, setIdentity }
