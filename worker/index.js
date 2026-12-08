import { DurableObject } from 'cloudflare:workers'
import { idleMs, verifyChallenge } from './security.js'
export { DerbyDirectory } from './directory.js'
import { applyPatch } from '../src/network/patch.ts'
import { grace, maxPeople, recoveryMs } from '../src/network/invite.ts'

const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
const actions = new Set([
  'wait',
  'choose-chair',
  'ready',
  'name',
  'bet',
  'vip',
  'chat',
  'stats-update',
  'stats-request',
  'stats-reply',
  'host-ready',
])
const direct = new Set(['stats-request', 'stats-reply', 'host-probe'])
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
  }
  prepare(owner) {
    if (this.state) throw Error('Already allocated')
    this.sql.exec('CREATE TABLE IF NOT EXISTS checkpoint(id INTEGER PRIMARY KEY, data TEXT NOT NULL)')
    const now = Date.now()
    this.state = { owner, room: null, missing: now, empty: now, activity: now }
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
    this.sql.exec('INSERT OR REPLACE INTO checkpoint(id,data) VALUES (1,?)', json(this.state))
  }
  get host() {
    return this.clients.get(this.state?.owner)
  }
  everyone(data, except) {
    const text = typeof data === 'string' ? data : json(data)
    for (const ws of this.clients.values()) if (ws !== except) send(ws, text)
  }
  members() {
    return Array.from(this.clients.values(), (ws) => ws.deserializeAttachment())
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
    if (state.empty) {
      state.empty = 0
      this.save()
    }
    if (id === state.owner) this.promote(id)
    else if (this.host) {
      send(this.host, { kind: 'arrive', id, name })
      if (state.room) this.probeHost()
    } else this.schedule()
    return response
  }
  promote(id) {
    const s = this.state
    this.lastSeen = Date.now()
    s.owner = id
    s.missing = 0
    this.probing = false
    if (s.room) s.room.owner = id
    this.save()
    this.schedule()
    this.everyone({ kind: 'following', owner: id }, this.host)
    send(this.host, { kind: 'lead', room: s.room, members: this.members(), remaining: s.remaining })
  }
  // Probe only when a guest needs an idle host. No repeating room timers.
  probeHost() {
    const now = Date.now()
    if (!this.host || this.probing || now - (this.lastSeen ?? 0) < 18000) return
    this.probing = true
    send(this.host, { kind: 'probe' })
    this.schedule()
  }
  schedule() {
    const s = this.state
    const at = s.empty
      ? s.empty + recoveryMs
      : !this.host
        ? s.missing + grace
        : this.probing
          ? Date.now() + grace
          : Infinity
    this.ctx.storage.setAlarm(Math.max(Date.now(), Math.min(at, s.activity + this.idleLimit())))
  }
  detach(ws) {
    const id = ws.deserializeAttachment()?.id
    if (!id || this.clients.get(id) !== ws) return
    this.clients.delete(id)
    ws.serializeAttachment(null)
    if (id === this.state.owner) {
      this.state.missing = Date.now()
      this.everyone({ kind: 'paused' })
    } else send(this.host, { kind: 'depart', id })
    if (!this.clients.size) this.state.empty = Date.now()
    if (!this.host) {
      this.save()
      this.schedule()
    }
  }
  webSocketClose(ws) {
    this.detach(ws)
    if (ws.readyState !== WebSocket.CLOSED) ws.close(1000)
  }
  webSocketError(ws) {
    this.detach(ws)
  }
  async alarm() {
    const s = this.state
    if (!s) return
    if (this.expired()) {
      this.dispose()
      await this.env.DIRECTORY.getByName('all').release(this.ctx.id.toString())
      return
    }
    if (this.host) {
      if (this.probing) {
        const host = this.host
        this.detach(host)
        host.close(4002, 'inactive')
      } else this.schedule()
      return
    }
    if (!this.clients.size || Date.now() < s.missing + grace) return this.schedule()
    this.elect()
  }
  webSocketMessage(ws, raw) {
    const id = ws.deserializeAttachment()?.id
    if (!id || this.clients.get(id) !== ws) return
    const leader = ws === this.host
    const now = Date.now()
    let rate = this.rates.get(ws)
    if (!rate || now - rate.start >= 1000) this.rates.set(ws, (rate = { start: now, n: 0 }))
    if (
      typeof raw !== 'string' ||
      raw.length > (leader ? 256 * 1024 : 2048) ||
      ++rate.n > (leader ? 120 : 30)
    ) {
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
    if (leader) this.lastSeen = now
    if (leader && this.probing) {
      this.probing = false
      this.schedule()
    }
    if (d.kind === 'ping') {
      send(ws, { kind: 'pong' })
      if (!leader) this.probeHost()
      return
    }
    if (!leader) {
      // Repair a single missed frame without asking the host to republish to everyone.
      if (d.kind === 'resync' && this.host && this.state.room) {
        if (rate.repaired) return
        rate.repaired = true
        send(ws, { kind: 'state', room: this.state.room, sentAt: this.state.sentAt })
      } else if (actions.has(d.kind)) send(this.host, { kind: 'action', id, data: d })
      return
    }
    if (d.kind === 'transfer' && !this.state.room?.playing && d.to !== id && open(this.clients.get(d.to))) {
      this.promote(d.to)
    } else if (d.kind === 'direct' && direct.has(d.data?.kind)) send(this.clients.get(d.to), d.data)
    else if (d.kind === 'chat') {
      this.state.activity = now
      this.save()
      this.everyone(raw, ws)
    } else if (d.kind === 'state' || d.kind === 'patch') {
      const s = this.state
      let room
      try {
        room = d.kind === 'patch' ? applyPatch(s.room, d) : d.room
      } catch {
        return
      }
      if (
        !room ||
        room.owner !== id ||
        !Number.isSafeInteger(room.revision) ||
        !Array.isArray(room.seats) ||
        room.seats.length > 8 ||
        !Array.isArray(room.queue) ||
        room.queue.length > maxPeople ||
        (room.playing && !room.game?.table)
      ) {
        send(ws, { kind: 'resync' })
        return
      }
      if (s.room && room.revision <= s.room.revision) return
      s.activity = now
      s.room = room
      s.sentAt = d.sentAt
      s.remaining = room.game?.table.stageUntil ? Math.max(0, room.game.table.stageUntil - d.sentAt) : null
      this.save()
      this.everyone(raw, ws)
    }
  }
}
