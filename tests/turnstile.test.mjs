import { test } from 'node:test'
import assert from 'node:assert/strict'
import { creationChallenge } from '../src/network/turnstile.js'

test('async Turnstile script renders once on load and disposes the widget after verification', async (t) => {
  const removed = []
  const node = () => ({ style: {}, append() {}, remove() {} })
  let script, options
  globalThis.document = { createElement: node, body: node(), head: { append: (el) => (script = el) } }
  globalThis.window = {
    turnstile: {
      ready() {
        throw Error('Async scripts cannot use ready')
      },
      render(_, config) {
        options = config
        return 'widget'
      },
      remove(id) {
        removed.push(id)
      },
    },
  }
  t.after(() => {
    delete globalThis.document
    delete globalThis.window
  })
  const result = creationChallenge('test')
  script.onload()
  assert.equal(options.action, 'create_room')
  options.callback('abc')
  assert.equal(await result, 'ts-616263')
  assert.deepEqual(removed, ['widget'])
})
