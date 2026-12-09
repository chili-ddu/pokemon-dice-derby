import { DurableObject } from 'cloudflare:workers'
import { idleMs, verifyChallenge } from './security.js'
export { DerbyDirectory } from './directory.js'
import { newRoom, arrive, people, prune, lobbyAction } from './lobby.js'
import { startGame, gameAction, advanceGame, dueAt, checkpoint, revive, view } from './tournament.js'
import { chatText } from '../src/network/text.js'
import { createPatchBuilder } from '../src/network/patch.ts'
import { grace, maxPeople, recoveryMs } from '../src/network/invite.ts'

const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
const json = JSON.stringify
const open = (ws) => ws?.readyState === WebSocket.OPEN
function send(ws, data) {
  if (open(ws)) ws.send(typeof data === 'string' ? data : json(data))
}

function reject(kind) {
  const [client, ws] = Object.values(new WebSocketPair())
  ws.accept()
  send(ws, { kind })
  ws.close(1000, kind)
  return new Response(null, {
    status: 101,
    webSocket: client,
    headers: { 'Sec-WebSocket-Protocol': 'derby' },
  })
}

// The room capability and browser proof stay out of paths, query strings and game state.
// Only the public, room-specific member ID reaches the Durable Object or other players.
export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin')
    const local = env.LOCAL === 'true' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
    if (!local && origin !== env.SITE_ORIGIN) return new Response(null, { status: 403 })
    if (
      new URL(req.url).pathname !== '/v1/socket' ||
      req.headers.get('Upgrade')?.toLowerCase() !== 'websocket'
    )
      return new Response(null, { status: 404 })
    const [protocol, room, proof, name, challenge, extra] = (
      req.headers.get('Sec-WebSocket-Protocol') || ''
    ).split(/,\s*/)
    const create = room === 'create'
    if (
      protocol !== 'derby' ||
      extra !== undefined ||
      (!create && challenge !== undefined) ||
      (!create && !/^[a-f0-9]{32}$/.test(room)) ||
      !/^[a-f0-9]{64}$/.test(proof) ||
      !/^(?:[a-f0-9]{2}){1,40}$/.test(name)
    )
      return new Response(null, { status: 400 })
    const ip = req.headers.get('CF-Connecting-IP') || 'local'
    const limit = create ? env.CREATE_LIMIT : env.JOIN_LIMIT
    if (!(await limit.limit({ key: ip })).success) return reject('rate-limit')
    if (create && !local && !(await verifyChallenge(env, challenge, ip))) return reject('verification')
    const token = create ? hex(crypto.getRandomValues(new Uint8Array(16))) : room
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(proof + ':' + token))
    const headers = new Headers({
      Upgrade: 'websocket',
      'Sec-WebSocket-Protocol': 'derby',
      'X-Member': hex(new Uint8Array(hash)),
      'X-Name': name,
    })
    const roomId = env.ROOMS.idFromName(token)
    if (create) {
      const creator = env.DIRECTORY.idFromName('creator:' + ip).toString()
      const accepted = await env.DIRECTORY.getByName('all').reserve(
        roomId.toString(),
        creator,
        headers.get('X-Member'),
      )
      if (!accepted) return reject('capacity')
      headers.set('X-Create', token)
    }
    return env.ROOMS.get(roomId).fetch('https://room/socket', { headers })
  },
}

export class DerbyRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.sql = ctx.storage.sql
    this.clients = new Map()
    for (const ws of ctx.getWebSockets()) {
      const member = ws.deserializeAttachment()
      if (member) this.clients.set(member.id, ws)
    }
    const exists = this.sql.exec("SELECT 1 FROM sqlite_master WHERE name='checkpoint'").toArray().length
    this.state = exists
      ? JSON.parse(this.sql.exec('SELECT data FROM checkpoint WHERE id=1').toArray()[0]?.data ?? 'null')
      : null
    this.rates = new WeakMap()
    this.buildPatch = createPatchBuilder()
    // A legacy browser-authored checkpoint is not a trusted tournament.
    if (this.state && !Object.hasOwn(this.state, 'game')) this.dispose()
    if (this.state?.game) revive(this.state.game)
    this.armTimer()
  }
  prepare(owner) {
    if (this.state) throw Error('Already allocated')
    this.sql.exec('CREATE TABLE IF NOT EXISTS checkpoint(id INTEGER PRIMARY KEY, data TEXT NOT NULL)')
    const now = Date.now()
    this.state = { owner, room: newRoom(owner), game: null, missing: now, empty: now, activity: now }
    this.save()
    this.schedule()
  }
  expired() {
    const s = this.state
    return Date.now() >= s.activity + this.idleLimit() || (s.empty && Date.now() >= s.empty + recoveryMs)
  }
  idleLimit() {
    return this.env.LOCAL === 'true' && this.env.TEST_IDLE_MS ? Number(this.env.TEST_IDLE_MS) : idleMs
  }
  active() {
    if (this.state && this.expired()) this.dispose()
    return !!this.state
  }
  dispose() {
    for (const ws of this.clients.values()) {
      ws.serializeAttachment(null)
      send(ws, { kind: 'expired' })
      ws.close(4004, 'expired')
    }
    clearTimeout(this.timer)
    this.clients.clear()
    this.state = null
    this.ctx.storage.deleteAlarm()
    this.sql.exec('DELETE FROM checkpoint')
  }
  replaceCreator(member, full) {
    if (!this.active()) return 'closed'
    const onlyCreator =
      (!this.clients.size || (this.clients.size === 1 && this.clients.has(member))) &&
      this.state.owner === member
    if (full && !onlyCreator) return 'capacity'
    // A crown handed to a different person cannot be revoked by the creator's IP.
    if (this.state.owner !== member) return 'retained'
    const old = this.clients.get(member)
    if (old) {
      send(old, { kind: 'replaced' })
      this.detach(old)
      old.close(4001, 'replaced')
    }
    if (!this.clients.size) {
      this.dispose()
      return 'closed'
    }
    this.elect()
    return 'retained'
  }
  elect() {
    const next =
      this.state.room?.seats.find((p) => !p.bot && this.clients.has(p.id))?.id ??
      this.clients.keys().next().value
    this.promote(next)
  }
  save() {
    this.sql.exec(
      'INSERT OR REPLACE INTO checkpoint(id,data) VALUES (1,?)',
      json({ ...this.state, game: checkpoint(this.state.game) }),
    )
  }
  get host() {
    return this.clients.get(this.state?.owner)
  }
  everyone(data, except) {
    const text = typeof data === 'string' ? data : json(data)
    for (const ws of this.clients.values()) if (ws !== except) send(ws, text)
  }
  fetch(req) {
    const token = req.headers.get('X-Create')
    const id = req.headers.get('X-Member')
    const name = new TextDecoder().decode(
      Uint8Array.from(req.headers.get('X-Name').match(/../g), (v) => parseInt(v, 16)),
    )
    const state = this.state
    if (!state || this.expired()) return reject('closed')
    const past = [...(state.room?.seats || []), ...(state.room?.queue || [])].filter((p) => !p.bot)
    const known = id === state.owner || past.some((p) => p.id === id)
    if (state.empty && (!known || Date.now() >= state.empty + recoveryMs)) return reject('closed')
    const reserved = new Set([...this.clients.keys(), ...past.map((p) => p.id), state.owner])
    if (!reserved.has(id) && reserved.size >= maxPeople) return reject('full')
    const [client, ws] = Object.values(new WebSocketPair())
    const response = new Response(null, {
      status: 101,
      webSocket: client,
      headers: { 'Sec-WebSocket-Protocol': 'derby' },
    })
    const old = this.clients.get(id)
    if (old) {
      send(old, { kind: 'superseded' })
      old.serializeAttachment(null)
      old.close(4001, 'replaced')
    }
    this.ctx.acceptWebSocket(ws)
    ws.serializeAttachment({ id, name })
    this.clients.set(id, ws)
    send(ws, { kind: 'welcome', id, token })
    state.empty = 0
    if (id === state.owner) state.missing = 0
    arrive(state.room, id, name)
    // Only CREATE carries a token here. Rejoining must preserve a voluntary spectator choice.
    if (token && id === state.owner) lobbyAction(state.room, id, { kind: 'choose-chair' })
    this.publish(ws)
    return response
  }
  promote(id) {
    const s = this.state
    s.room.owner = s.owner = id
    s.missing = 0
    this.publish()
  }
  frame(seat = -1) {
    const { room, game } = this.state
    return { ...room, game: view(game, seat) }
  }
  sync(ws, id) {
    const i = this.state.room.seats.findIndex((p) => p.id === id)
    send(ws, { kind: 'state', room: this.frame(i), sentAt: Date.now() })
  }
  publish(joining) {
    const s = this.state
    s.room.revision++
    this.save()
    this.schedule()
    this.armTimer()
    if (s.game?.m.phase === 'draft') {
      // Each browser receives only its own two offers and pending selection.
      for (const [id, ws] of this.clients) this.sync(ws, id)
      return
    }
    const room = this.frame()
    const patch = this.buildPatch(room)
    if (patch && joining) send(joining, { kind: 'state', room, sentAt: Date.now() })
    this.everyone(patch ?? { kind: 'state', room, sentAt: Date.now() }, patch ? joining : undefined)
  }
  // A live room uses one local timer. The alarm also wakes an evicted object.
  armTimer() {
    clearTimeout(this.timer)
    const g = this.state?.game
    if (!g || !this.clients.size) return
    this.timer = setTimeout(() => this.tick(), Math.max(0, dueAt(g) - Date.now()))
  }
  tick() {
    const s = this.state,
      now = Date.now()
    if (!s?.game || !this.clients.size) return
    if (now < dueAt(s.game)) return this.armTimer()
    const g = s.game
    const oldBets = g.m.bets.length,
      oldRolls = g.rolls,
      phase = g.m.phase
    s.game = advanceGame(s.room, g, now)
    if (s.game === g && g.rolls === oldRolls && phase === g.m.phase && oldBets === g.m.bets.length) {
      // A bot that passes generates neither a broadcast nor a database write.
      this.armTimer()
      return
    }
    s.activity = now
    this.publish()
  }
  schedule() {
    const s = this.state,
      now = Date.now()
    let at = s.activity + this.idleLimit()
    if (s.empty) at = Math.min(at, s.empty + recoveryMs)
    else {
      if (!this.host) at = Math.min(at, s.missing + grace)
      for (const p of s.room.playing ? s.room.queue : people(s.room))
        if (!p.online) at = Math.min(at, p.gone + grace)
      if (s.game) at = Math.min(at, now + 15000)
    }
    // Keep an earlier wake-up rather than rewriting the alarm on every cast.
    if (this.alarmAt && this.alarmAt <= at) return
    this.alarmAt = Math.max(now, at)
    this.ctx.storage.setAlarm(this.alarmAt)
  }
  detach(ws) {
    const id = ws.deserializeAttachment()?.id
    if (!id || this.clients.get(id) !== ws) return
    this.clients.delete(id)
    ws.serializeAttachment(null)
    const s = this.state,
      now = Date.now()
    const p = people(s.room).find((p) => p.id === id)
    if (p) Object.assign(p, { online: false, gone: now, ready: false })
    if (id === s.owner) s.missing = now
    if (!this.clients.size) s.empty = now
    this.publish()
  }
  webSocketClose(ws) {
    this.detach(ws)
    if (ws.readyState !== WebSocket.CLOSED) ws.close(1000)
  }
  webSocketError(ws) {
    this.detach(ws)
  }
  async alarm() {
    this.alarmAt = 0
    const s = this.state
    if (!s) return
    if (this.expired()) {
      this.dispose()
      await this.env.DIRECTORY.getByName('all').release(this.ctx.id.toString())
      return
    }
    if (!this.clients.size) return this.schedule()
    const count = people(s.room).length
    prune(s.room, Date.now())
    if (!this.host && Date.now() >= s.missing + grace) return this.elect()
    if (people(s.room).length !== count) return this.publish()
    this.schedule()
    this.armTimer()
  }
  webSocketMessage(ws, raw) {
    const id = ws.deserializeAttachment()?.id
    if (!id || this.clients.get(id) !== ws) return
    const s = this.state,
      room = s.room,
      now = Date.now()
    let rate = this.rates.get(ws)
    if (!rate || now - rate.start >= 1000)
      this.rates.set(ws, (rate = { start: now, n: 0, chatAt: rate?.chatAt ?? 0 }))
    if (typeof raw !== 'string' || raw.length > 2048 || ++rate.n > 30) {
      this.detach(ws)
      ws.close(4003, 'limit')
      return
    }
    let d
    try {
      d = JSON.parse(raw)
    } catch {
      return
    }
    if (!d || typeof d.kind !== 'string') return
    if (d.kind === 'ping') return send(ws, { kind: 'pong' })
    if (d.kind === 'resync') {
      if (!rate.repaired) this.sync(ws, id)
      rate.repaired = true
      return
    }
    if (d.kind === 'chat') {
      const text = chatText(d.text)
      if (!text || d.game !== room.gameId || now < rate.chatAt) return
      rate.chatAt = now + 600
      s.activity = now
      this.save()
      this.everyone({
        kind: 'chat',
        game: room.gameId,
        sender: id,
        text,
        seq: Number.isSafeInteger(d.seq) ? d.seq : undefined,
      })
      return
    }
    if (d.kind === 'stats-request' || d.kind === 'stats-reply') {
      if (typeof d.nonce !== 'string' || d.nonce.length !== 32 || id === d.to) return
      return send(this.clients.get(d.to), {
        kind: d.kind,
        from: id,
        nonce: d.nonce,
        stats: d.kind === 'stats-reply' ? d.stats : undefined,
      })
    }
    if (
      d.kind === 'transfer' &&
      !room.playing &&
      id === s.owner &&
      d.to !== id &&
      open(this.clients.get(d.to))
    ) {
      s.activity = now
      return this.promote(d.to)
    }
    if (room.playing) {
      if (d.kind !== 'bet' && d.kind !== 'vip') return
      if (now >= dueAt(s.game)) this.tick()
      if (!s.game || !gameAction(room, s.game, id, d, now)) return
      if (d.kind === 'vip') {
        this.save()
        this.sync(ws, id)
        return
      }
    } else {
      if (!lobbyAction(room, id, d)) return
      if (room.playing) s.game = startGame(room, now)
    }
    s.activity = now
    this.publish()
  }
}
