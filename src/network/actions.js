import { entrants } from '../data/entrants.js'
import { raceState } from '../game/raceState.js'
import { finalizeVip } from '../game/rounds.js'
import { gameState } from '../game/state.js'
import { commitHost } from './handoff.js'
import { publishGame } from './mirror.js'
import { isLeader, members, session } from './session.js'
import { broadcast } from './sync.js'
import { post } from './transport.js'
import { safeName } from '../storage/profile.js'
import { paintBets } from '../ui/board.js'
import { relayChat } from '../ui/chat.js'
import { chooseChair, moveToQueue } from '../ui/lobby.js'
import { betTarget } from '../ui/picker.js'
import { cacheSummary, relayStats } from '../ui/records.js'

function handleAction(id, d) {
  if (!isLeader() || !d || typeof d !== 'object') return
  const p = members().find((p) => p.id === id && p.online)
  if (!p) return
  const i = session.room.seats.indexOf(p)
  if (d.kind === 'host-ready') {
    commitHost(id, d.nonce)
    return
  }
  if (d.kind === 'chat') {
    relayChat(p, d)
    return
  }
  if (d.kind === 'stats-update' && i >= 0) {
    cacheSummary(id, d.stats)
    return
  }
  if (d.kind === 'stats-request' || d.kind === 'stats-reply') {
    relayStats(id, d)
    return
  }
  if (!session.room.playing) {
    if (d.kind === 'wait') {
      moveToQueue(id, d.target)
      return
    }
    if (d.kind === 'choose-chair') {
      chooseChair(p)
      if (session.room.seats.includes(p)) cacheSummary(id, d.stats)
      return
    }
    if (d.kind === 'ready' && i >= 0 && id !== session.room.owner) {
      p.ready = d.ready === true
      broadcast()
    }
    if (d.kind === 'name' && typeof d.name === 'string' && safeName(d.name)) {
      p.name = safeName(d.name)
      const named = entrants.findIndex((e) => p.name.startsWith(e[2][0][2]))
      if (named >= 0) p.avatar = named
      broadcast()
    }
    return
  }
  if (i < 0 || d.round !== gameState.match.round || d.game !== session.room.gameId) return
  if (d.kind === 'bet' && Number.isInteger(d.token) && typeof d.spot === 'string') {
    const target = betTarget(i, d.token, gameState.match.slots.get(d.spot))
    if (!target || !gameState.match.place(i, d.token, target.id, raceState.rolls)) return
    paintBets()
    publishGame()
  }
  if (d.kind === 'vip' && gameState.match.phase === 'draft' && Number.isInteger(d.card)) {
    if (Date.now() >= gameState.match.stageUntil) {
      finalizeVip()
      return
    }
    if (gameState.match.selectVip(i, d.card)) publishGame()
  }
}
function sendAction(d) {
  if (!session.connected) return
  if (isLeader()) handleAction(session.me, d)
  else post(d)
}

export { handleAction, sendAction }
