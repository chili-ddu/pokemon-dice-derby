import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { unstable_dev } from 'wrangler'
import WebSocket from 'ws'
import { grace, recoveryMs, maxPeople } from '../src/network/invite.ts'

import { verifyChallenge, idleMs, roomLimit } from '../worker/security.js'
let worker,
  ipCounter = 0
function start(vars = {}) {
  return unstable_dev('worker/index.js', {
    config: 'wrangler.jsonc',
    ip: '127.0.0.1',
    port: 0,
    inspectorPort: 0,
    local: true,
    vars: { LOCAL: 'true', ...vars },
    persist: false,
    logLevel: 'error',
    experimental: { disableExperimentalWarning: true, disableDevRegistry: true },
  })
}
before(async () => {
  worker = await start()
})
after(async () => worker?.stop())

const random = (n = 32) => randomBytes(n).toString('hex')
function client(
  t,
  room = 'create',
  proof = random(),
  origin = 'http://127.0.0.1:49846',
  ip = '192.0.2.' + ++ipCounter,
  server = worker,
) {
  const ws = new WebSocket('ws://127.0.0.1:' + server.port + '/v1/socket', ['derby', room, proof, '6162'], {
    origin,
    headers: { 'CF-Connecting-IP': ip },
  })
  const queue = []
  ws.on('message', (data) => queue.push(JSON.parse(data)))
  t.after(() => ws.terminate())
  return {
    ws,
    proof,
    queue,
    send: (data) => ws.send(JSON.stringify(data)),
    async take(kind, ms = 3000) {
      const end = Date.now() + ms
      while (!queue.some((d) => d.kind === kind)) {
        if (Date.now() >= end) assert.fail('Missing ' + kind + ', got ' + queue.map((d) => d.kind))
        await delay(10)
      }
      return queue.splice(
        queue.findIndex((d) => d.kind === kind),
        1,
      )[0]
    },
  }
}
async function create(t) {
  const host = client(t)
  const { id, token } = await host.take('welcome')
  const { room } = await host.take('state')
  assert.equal(room.owner, id)
  assert.equal(room.seats.length, 1)
  assert.equal(room.seats[0].id, id)
  assert.equal(room.seats[0].chair, 0)
  assert.equal(room.queue.length, 0)
  return { host, id, token }
}
const snapshot = (owner, people = [], revision = 1) => ({
  kind: 'state',
  sentAt: Date.now(),
  room: {
    owner,
    revision,
    playing: false,
    game: null,
    seats: [owner, ...people].map((id) => ({ id })),
    queue: [],
  },
})

test('only the configured site may use the relay, and a link cannot create a room', async (t) => {
  const bad = client(t, 'create', random(), 'https://example.org')
  const [error] = await once(bad.ws, 'error')
  assert.match(error.message, /403/)
  await client(t, random(16)).take('closed')
})

test('only CREATE seats the host, and reconnect preserves the selected role', async (t) => {
  const { host, id, token } = await create(t)
  const guest = client(t, token)
  const invited = (await guest.take('welcome')).id
  const joined = (await host.take('state')).room
  assert.equal(joined.seats.length, 1)
  assert.equal(joined.queue[0].id, invited)
  const reload = client(t, token, host.proof)
  const seated = (await reload.take('state')).room
  assert.deepEqual(seated.seats, joined.seats)
  reload.send({ kind: 'wait', target: id })
  assert.equal((await reload.take('state')).room.seats.length, 0)
  const back = client(t, token, host.proof)
  const watching = (await back.take('state')).room
  assert.equal(watching.owner, id)
  assert.equal(watching.seats.length, 0)
  assert.ok(watching.queue.some((p) => p.id === id))
})

test('the server fixes sender identity, isolates rooms and ignores forged authority', async (t) => {
  const { host, id, token } = await create(t),
    other = await create(t)
  const b = client(t, token),
    guest = (await b.take('welcome')).id
  await host.take('state')
  await b.take('state')
  b.send({ kind: 'transfer', to: guest })
  b.send(snapshot(guest, [], 500))
  b.send({ kind: 'add-bot', chair: 4 })
  b.send({ kind: 'choose-chair', id })
  const room = (await host.take('state')).room
  assert.equal(room.owner, id)
  assert.equal(room.revision, 3)
  assert.deepEqual(
    room.seats.map((p) => p.id),
    [id, guest],
  )
  b.send({ kind: 'chat', game: '', sender: id, text: 'hi' })
  assert.equal((await host.take('chat')).sender, guest)
  host.send({ kind: 'transfer', to: guest })
  assert.equal((await host.take('state')).room.owner, guest)
  host.send(snapshot(id, [], 99))
  host.send({ kind: 'resync' })
  assert.equal((await host.take('state')).room.owner, guest)
  assert.equal(other.host.queue.length, 0)
})

test('refresh keeps the crown and a running race survives host loss with a seated successor', async (t) => {
  const { host, id, token } = await create(t)
  const spectator = client(t, token)
  await spectator.take('welcome')
  const b = client(t, token),
    guest = (await b.take('welcome')).id
  const reload = client(t, token, host.proof)
  assert.equal((await reload.take('welcome')).id, id)
  assert.equal((await reload.take('state')).room.owner, id)
  b.send({ kind: 'choose-chair' })
  b.send({ kind: 'ready', ready: true })
  await reload.take('state')
  await reload.take('state')
  reload.send({ kind: 'add-bot', chair: 2 })
  await reload.take('state')
  reload.send({ kind: 'start' })
  const start = (await reload.take('state')).room
  assert.equal(start.playing, true)
  assert.equal(start.game.rolls, 0)
  assert.equal(start.seats[2].bot, start.game.table.players[2].bot.type)
  assert.ok(!('vipDeck' in start.game.table))
  reload.send({ kind: 'transfer', to: guest })
  reload.send({
    kind: 'patch',
    base: start.revision,
    roster: { revision: start.revision + 1 },
    race: { rolls: 999 },
  })
  reload.send({ kind: 'resync' })
  assert.equal((await reload.take('state')).room.owner, id)
  reload.ws.close()
  await once(reload.ws, 'close')
  await delay(grace + 600)
  b.queue.length = 0
  b.send({ kind: 'resync' })
  const next = (await b.take('state')).room
  assert.equal(next.owner, guest)
  assert.equal(next.gameId, start.gameId)
  assert.equal(next.game.rolls, 0)
  assert.equal(next.game.firstAt, start.game.firstAt)
  const spot = ['r0-0', 'r0-1', 'r0-2'].find((id) => !next.game.table.bets.some((b) => b.spot === id))
  b.send({ kind: 'bet', token: 0, spot, game: start.gameId, round: 1 })
  assert.ok((await b.take('patch')).table.bets.some((bet) => bet.player === 1))
  await delay(6100)
  b.send({ kind: 'resync' })
  const current = (await b.take('state')).room
  assert.ok(current.game.rolls >= 1 && current.game.rolls < 5)
  assert.ok(current.game.table.bets.some((bet) => bet.player === 1 && bet.spot === spot))
  assert.ok(!spectator.queue.some((m) => m.kind === 'paused'))
})

test('24 browsers can share one room, newcomers get full and members can reconnect', async (t) => {
  const { host, token } = await create(t)
  const guests = Array.from({ length: maxPeople - 1 }, () => client(t, token))
  await Promise.all(guests.map((g) => g.take('welcome')))
  await client(t, token).take('full')
  const returned = client(t, token, guests[0].proof)
  await returned.take('welcome')
  host.send({ kind: 'chat', game: '', text: 'test' })
  await Promise.all([returned, ...guests.slice(1)].map((g) => g.take('chat')))
})

test('empty rooms admit only returning members until expiry, then nobody', async (t) => {
  const { host, token, id } = await create(t)
  host.send(snapshot(id))
  host.ws.close()
  await once(host.ws, 'close')
  await client(t, token).take('closed')
  const back = client(t, token, host.proof)
  assert.equal((await back.take('state')).room.owner, id)
  back.ws.close()
  await once(back.ws, 'close')
  await delay(recoveryMs + 300)
  await client(t, token, host.proof).take('closed')
})

test('resync returns only the confirmed revision and oversized guest traffic is dropped', async (t) => {
  const { host, id, token } = await create(t)
  const b = client(t, token)
  const guest = (await b.take('welcome')).id
  await host.take('state')
  await b.take('state')
  host.send({ kind: 'patch', base: 9, roster: { revision: 10 } })
  b.send({ kind: 'resync' })
  assert.equal((await b.take('state')).room.revision, 2)
  b.send({ kind: 'chat', text: 'a'.repeat(2200) })
  const room = (await host.take('state')).room
  assert.equal(room.queue.find((p) => p.id === guest).online, false)
})

test('creating from the same IP replaces the creator while friends keep playing', async (t) => {
  const make = () => client(t, 'create', random(), undefined, '198.51.100.1')
  const old = make()
  const { id, token } = await old.take('welcome')
  const guest = client(t, token, random(), undefined, '198.51.100.1')
  const member = (await guest.take('welcome')).id
  await guest.take('state')
  const next = make()
  const newToken = (await next.take('welcome')).token
  assert.notEqual(newToken, token)
  await old.take('replaced')
  let update = await guest.take('state')
  if (update.room.owner !== member) update = await guest.take('state')
  assert.equal(update.room.owner, member)
  const third = make()
  await third.take('state')
  await next.take('replaced')
  await client(t, newToken).take('closed')
  guest.send({ kind: 'ping' })
  await guest.take('pong')
})

test('ten simultaneous rooms, no eviction of a busy room on a refused create, solo replacement allowed', async (t) => {
  const server = await start()
  try {
    const make = (i) => client(t, 'create', random(), undefined, '203.0.113.' + i, server)
    const first = make(1)
    const { token, id } = await first.take('welcome')
    const friend = client(t, token, random(), undefined, '203.0.113.1', server)
    const member = (await friend.take('welcome')).id
    await friend.take('state')
    const more = Array.from({ length: roomLimit - 1 }, (_, i) => make(i + 2))
    await Promise.all(more.map((g) => g.take('state', 5000)))
    await make(11).take('capacity')
    await make(1).take('capacity')
    first.send({ kind: 'ping' })
    await first.take('pong')
    await make(2).take('state')
    await more[0].take('replaced')
    await make(12).take('capacity')
  } finally {
    await server.stop()
  }
})
test('idle expiry ignores pings, real activity extends the lifetime', async (t) => {
  assert.equal(idleMs, 600000)
  const server = await start({ TEST_IDLE_MS: '1800' })
  try {
    const host = client(t, 'create', random(), undefined, '203.0.113.55', server)
    const { token } = await host.take('welcome')
    await delay(1100)
    host.send({ kind: 'chat', game: '', text: 'playing' })
    await delay(1050)
    host.send({ kind: 'ping' })
    await host.take('pong')
    await host.take('expired', 2800)
    await client(t, token, random(), undefined, '203.0.113.55', server).take('closed')
  } finally {
    await server.stop()
  }
})
test('Turnstile fails closed, requires both the expected site and the CREATE action', async (t) => {
  const env = { TURNSTILE_SECRET_KEY: 'test-only', SITE_ORIGIN: 'https://chili-ddu.github.io' }
  const token = 'ts-616263'
  const success = { success: true, hostname: 'chili-ddu.github.io', action: 'create_room' }
  const verify = async (overrides) =>
    verifyChallenge(env, token, '192.0.2.5', async (url, options) => {
      assert.equal(options.body.get('response'), 'abc')
      return Response.json({ ...success, ...overrides })
    })
  assert.equal(await verify({}), true)
  for (const invalid of [{ success: false }, { hostname: 'example.org' }, { action: 'join' }])
    assert.equal(await verify(invalid), false)
  assert.equal(await verifyChallenge(env, undefined, '192.0.2.5'), false)
  await client(t, 'create', random(), env.SITE_ORIGIN).take('verification')
})

test('the same guest identity resumes the seated player even after changing networks', async (t) => {
  const { host, id, token } = await create(t)
  const first = client(t, token)
  const guest = (await first.take('welcome')).id
  await first.take('state')
  first.send({ kind: 'choose-chair' })
  first.send({ kind: 'ready', ready: true })
  await first.take('state')
  const state = await first.take('state')
  const next = client(t, token, first.proof)
  assert.equal((await next.take('welcome')).id, guest)
  await first.take('superseded')
  assert.deepEqual((await next.take('state')).room.seats, state.room.seats)
})
