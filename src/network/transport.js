const randomId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join('')
const digest = async (text) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('')
const transport = {
  identity: undefined,
  alias: undefined,
  peer: null,
  link: null,
  links: new Map(),
  rejoinTimer: undefined,
  watchdog: undefined,
  lastBeat: 0,
  attempt: 0,
  lossAt: 0,
}

const grace = 5000

export { digest, grace, randomId, transport }
