import { stadiumBots } from '../src/data/bots.js'
import { entrants } from '../src/data/entrants.js'
import { safeName } from '../src/network/text.js'
import { grace } from '../src/network/invite.ts'

export function newRoom(owner) {
  return { owner, seats: [], queue: [], lockedChairs: [], playing: false, gameId: '', revision: 0 }
}
const chairs = Array.from({ length: 8 }, (_, i) => i)
export const people = (room) => [...room.seats, ...room.queue]
function rename(p, name) {
  p.name = name
  const index = entrants.findIndex((e) => name.startsWith(e[2][0][2]))
  if (index >= 0) p.avatar = index
}
export function arrive(room, id, name) {
  const all = people(room)
  let p = all.find((p) => p.id === id)
  if (!p) {
    const avatar = parseInt(id.slice(0, 6), 16) % 9
    p = { id, avatar, ready: false }
    if (all.some((m) => m.avatar === avatar))
      p.avatar = Math.max(
        0,
        entrants.findIndex((_, i) => !all.some((m) => m.avatar === i)),
      )
    room.queue.push(p)
  }
  if (!room.playing || !p.name) rename(p, safeName(name) || 'Guest')
  p.online = true
  delete p.gone
}
export function prune(room, now) {
  const keep = (p) => p.online || now < p.gone + grace
  room.queue = room.queue.filter(keep)
  if (!room.playing) room.seats = room.seats.filter(keep)
}
export function lobbyAction(room, id, d) {
  const { seats, queue, lockedChairs } = room
  const owner = id === room.owner,
    player = people(room).find((p) => p.id === id && p.online && !p.bot)
  if (!player || room.playing) return false
  const vacant = (c) => chairs.includes(c) && !seats.some((p) => p.chair === c)
  const available = (c) => vacant(c) && !lockedChairs.includes(c)
  switch (d.kind) {
    case 'name':
      if (typeof d.name !== 'string' || !safeName(d.name)) return false
      rename(player, safeName(d.name))
      break
    case 'ready':
      if (owner || !seats.includes(player) || typeof d.ready !== 'boolean' || player.ready === d.ready)
        return false
      player.ready = d.ready
      break
    case 'choose-chair': {
      const chair = chairs.find(available)
      if (chair == null || !queue.includes(player)) return false
      queue.splice(queue.indexOf(player), 1)
      seats.push(Object.assign(player, { chair, ready: false }))
      break
    }
    case 'wait': {
      const i = seats.findIndex((p) => p.id === d.target && p.online && !p.bot)
      if (i < 0 || (!owner && id !== d.target)) return false
      const [p] = seats.splice(i, 1)
      delete p.chair
      p.ready = false
      queue.push(p)
      break
    }
    case 'toggle-chair':
      if (!owner || !vacant(d.chair)) return false
      if (lockedChairs.includes(d.chair)) lockedChairs.splice(lockedChairs.indexOf(d.chair), 1)
      else lockedChairs.push(d.chair)
      break
    case 'add-bot': {
      if (!owner || !available(d.chair)) return false
      const pool = stadiumBots.filter((b) => !seats.some((p) => p.bot === b.type))
      const bot = pool[Math.floor(Math.random() * pool.length)]
      const avatar = entrants.findIndex((_, i) => !seats.some((p) => p.avatar === i))
      seats.push({
        id: 'bot-' + bot.type,
        bot: bot.type,
        name: 'BOT ' + bot.name,
        avatar,
        chair: d.chair,
        ready: true,
        online: true,
      })
      break
    }
    case 'remove-bot': {
      const i = seats.findIndex((p) => p.bot && p.id === d.target)
      if (!owner || i < 0) return false
      seats.splice(i, 1)
      break
    }
    case 'start':
      if (!owner || seats.length < 2 || !seats.every((p) => p.online && (p.ready || p.id === id)))
        return false
      room.gameId = crypto.randomUUID().replaceAll('-', '')
      room.playing = true
      break
    default:
      return false
  }
  return true
}
