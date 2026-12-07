import { ui } from '../locales/language.js'

const session = { room: null, me: '', connected: false, hosting: false, applying: false, lastPhase: '' }
const connection = {
  leaving: false,
  shownGame: '',
  turnSeen: -1,
  castSeen: -1,
  netMessage: ui('경기장에 연결 중…'),
}
const isLeader = () => session.hosting && session.connected && session.room?.owner === session.me
const mySeat = () => session.room?.seats.findIndex((p) => p.id === session.me) ?? -1
const queueAt = () => session.room?.queue.findIndex((p) => p.id === session.me) ?? -1
function members() {
  return [...session.room.seats, ...session.room.queue]
}
function myself() {
  return session.room && members().find((p) => p.id === session.me)
}

export { connection, isLeader, members, mySeat, myself, queueAt, session }
