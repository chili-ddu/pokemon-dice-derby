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
  assert.equal((await host.take('lead')).members[0].id, id)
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

test('the relay fixes sender identity, isolates rooms and rejects stale host writes', async (t) => {
  const { host, id, token } = await create(t)
  const other = await create(t)
  const b = client(t, token)
  const guest = (await b.take('welcome')).id
  const arrive = await host.take('arrive')
  assert.deepEqual(arrive, { kind: 'arrive', id: guest, name: 'ab' })
  host.send(snapshot(id, [guest]))
  await b.take('state')
  b.send({ kind: 'transfer', to: guest })
  b.send(snapshot(guest, [], 500))
  b.send({ kind: 'ready', id, ready: true })
  assert.equal((await host.take('action')).id, guest)
  host.send({ kind: 'transfer', to: guest })
  const lead = await b.take('lead')
  assert.equal(lead.room.owner, guest)
  assert.equal(lead.room.revision, 1)
  await host.take('following')
  host.send(snapshot(id, [], 99))
  host.send({ kind: 'ready', ready: true })
  await b.take('action')
  assert.equal(b.queue.length, 0)
  assert.equal(other.host.queue.length, 0)
})

test('refresh replaces a socket, then a disconnected host yields the latest patch to a seated player', async (t) => {
  const { host, id, token } = await create(t)
  const spectator = client(t, token)
  await spectator.take('welcome')
  const b = client(t, token)
  const guest = (await b.take('welcome')).id
  const reload = client(t, token, host.proof)
  assert.equal((await reload.take('welcome')).id, id)
  await reload.take('lead')
  const s = snapshot(id, [guest])
  s.room.playing = true
  s.room.game = { rolls: 1, table: { round: 1 } }
  reload.send(s)
  await b.take('state')
  reload.send({ kind: 'patch', base: 1, roster: { revision: 2 }, race: { rolls: 2 }, table: {} })
  await b.take('patch')
  reload.send({ kind: 'transfer', to: guest })
  reload.ws.close()
  await b.take('paused')
  const lead = await b.take('lead', grace + 3500)
  assert.equal(lead.room.owner, guest)
  assert.equal(lead.room.game.rolls, 2)
  assert.equal(lead.room.revision, 2)
  assert.ok(!spectator.queue.some((d) => d.kind === 'lead'))
})

test('24 browsers can share one room, newcomers get full and members can reconnect', async (t) => {
  const { host, token } = await create(t)
  const guests = Array.from({ length: maxPeople - 1 }, () => client(t, token))
  await Promise.all(guests.map((g) => g.take('welcome')))
  await client(t, token).take('full')
  const returned = client(t, token, guests[0].proof)
  await returned.take('welcome')
  host.send({ kind: 'chat', text: 'test' })
  await Promise.all([returned, ...guests.slice(1)].map((g) => g.take('chat')))
})

test('empty rooms admit only returning members until expiry, then nobody', async (t) => {
  const { host, token, id } = await create(t)
  host.send(snapshot(id))
  host.ws.close()
  await once(host.ws, 'close')
  await client(t, token).take('closed')
  const back = client(t, token, host.proof)
  assert.equal((await back.take('lead')).room.revision, 1)
  back.ws.close()
  await once(back.ws, 'close')
  await delay(recoveryMs + 300)
  await client(t, token, host.proof).take('closed')
})

test('a missing revision requests a fresh state and oversized guest traffic is dropped', async (t) => {
  const { host, id, token } = await create(t)
  const b = client(t, token)
  const guest = (await b.take('welcome')).id
  await host.take('arrive')
  host.send(snapshot(id, [guest]))
  await b.take('state')
  host.send({ kind: 'patch', base: 9, roster: { revision: 10 } })
  await host.take('resync')
  b.send({ kind: 'resync' })
  assert.equal((await b.take('state')).room.revision, 1)
  b.send({ kind: 'chat', text: 'a'.repeat(2200) })
  assert.equal((await host.take('depart')).id, guest)
  assert.ok(!host.queue.some((d) => d.kind === 'action'))
})

test('creating from the same IP replaces the creator while friends keep playing', async (t) => {
  const make = () => client(t, 'create', random(), undefined, '198.51.100.1')
  const old = make()
  const { id, token } = await old.take('welcome')
  const guest = client(t, token, random(), undefined, '198.51.100.1')
  const member = (await guest.take('welcome')).id
  old.send(snapshot(id, [member]))
  await guest.take('state')
  const next = make()
  const newToken = (await next.take('welcome')).token
  assert.notEqual(newToken, token)
  await old.take('replaced')
  assert.equal((await guest.take('lead')).room.owner, member)
  const third = make()
  await third.take('lead')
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
    first.send(snapshot(id, [member]))
    await friend.take('state')
    const more = Array.from({ length: roomLimit - 1 }, (_, i) => make(i + 2))
    await Promise.all(more.map((g) => g.take('lead', 5000)))
    await make(11).take('capacity')
    await make(1).take('capacity')
    first.send({ kind: 'ping' })
    await first.take('pong')
    await make(2).take('lead')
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
    host.send({ kind: 'chat', text: 'playing' })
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
  await host.take('arrive')
  const state = snapshot(id, [guest])
  state.room.seats[1].chair = 5
  state.room.seats[1].ready = true
  host.send(state)
  await first.take('state')
  const next = client(t, token, first.proof)
  assert.equal((await next.take('welcome')).id, guest)
  assert.equal((await host.take('arrive')).id, guest)
  await first.take('superseded')
  next.send({ kind: 'resync' })
  assert.deepEqual((await next.take('state')).room.seats, state.room.seats)
  assert.equal(
    host.queue.some((m) => m.kind === 'depart'),
    false,
  )
})
