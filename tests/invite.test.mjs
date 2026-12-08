import test from 'node:test'
import assert from 'node:assert/strict'
import { parseInvitation, invitationUrl, roomAddress } from '../src/network/invite.ts'

const token = '01ab'.repeat(8)
const base = 'https://example.org/pokemon-dice-derby/'

test('only an empty fragment opens CREATE, only valid invitation links can join', () => {
  assert.deepEqual(parseInvitation(''), { kind: 'home' })
  for (const hash of [
    '#create',
    '#room=',
    '#room=short',
    '#' + token,
    '#room=' + token + '&create=1',
    '#room=' + 'z'.repeat(32),
  ]) {
    assert.equal(parseInvitation(hash).kind, 'invalid')
  }
  const link = new URL(invitationUrl(base + '?utm_source=friend#old', token))
  assert.equal(link.href, base + '#room=' + token)
  assert.deepEqual(parseInvitation(link.hash), { kind: 'join', token })
})

test('host and guest derive one room address without exposing the invitation token', async () => {
  const a = await roomAddress('https://example.org', '/game/', token)
  assert.equal(a, await roomAddress('https://example.org', '/game/index.html', token))
  assert.notEqual(a, await roomAddress('https://example.org', '/game/', 'b'.repeat(32)))
  assert.notEqual(a, await roomAddress('https://example.org', '/different/', token))
  assert.ok(!a.includes(token))
})
