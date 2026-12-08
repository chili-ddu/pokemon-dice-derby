import test from 'node:test'
import assert from 'node:assert/strict'
import { readStore } from '../src/storage/store.ts'

// A separate in-memory origin keeps migration tests away from actual profiles.
const data = new Map()
globalThis.localStorage = {
  get length() {
    return data.size
  },
  getItem(key) {
    return data.get(key) ?? null
  },
  setItem(key, value) {
    data.set(key, value)
  },
  removeItem(key) {
    data.delete(key)
  },
  key(i) {
    return [...data.keys()][i]
  },
}
globalThis.window = { localStorage, sessionStorage: { getItem: () => null } }
globalThis.location = { pathname: '/pokemon-dice-derby/' }
const { readBook, appendResult, recordsPrefix } = await import('../src/storage/book.js')
const { roomKey } = await import('../src/storage/keys.ts')
const legacy = 'poke-race-results:v1:/pokemon-dice-race/:online:main:'
const result = { at: 1, count: 2, rank: 1, total: 25, rounds: [{ hits: 1, bets: 2 }] }

test('renamed site shares original room and profile keys', () => {
  assert.equal(recordsPrefix(), legacy)
  assert.equal(roomKey, 'stadium-200-v1:/pokemon-dice-race/')
})
test('bounded history keeps totals and ignores a repeated game', () => {
  data.clear()
  data.set(legacy + '1', JSON.stringify(result))
  assert.equal(readBook().summary.wins, 1)
  assert.equal(data.has(legacy + '1'), false)
  for (let i = 2; i <= 55; i++) appendResult(legacy + i, { ...result, at: i })
  appendResult(legacy + '55', { ...result, at: 55 })
  const { summary, recent } = readBook()
  assert.equal(recent.length, 50)
  assert.equal(recent[0].at, 55)
  assert.deepEqual(summary, { completed: 55, wins: 55, hits: 55, bets: 110, high: 25 })
})
test('a failed write leaves the old record intact', () => {
  data.clear()
  data.set(legacy + '1', JSON.stringify(result))
  const setItem = localStorage.setItem
  try {
    localStorage.setItem = () => {
      throw Error('quota')
    }
    assert.equal(readBook().recent.length, 1)
    assert.ok(data.has(legacy + '1'))
  } finally {
    localStorage.setItem = setItem
  }
  data.set('bad', '{')
  assert.equal(readStore('localStorage', 'bad'), null)
})

test('rooms use different chat keys while the profile stays the same', async () => {
  const keys = await import('../src/storage/keys.ts')
  const member = keys.memKey
  keys.setRoomScope('room-a')
  const first = keys.roomStorageKey
  const prefix = recordsPrefix()
  keys.setRoomScope('room-b')
  assert.notEqual(keys.roomStorageKey, first)
  assert.equal(keys.memKey, member)
  assert.equal(recordsPrefix(), prefix)
})
