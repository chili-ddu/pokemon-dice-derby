const randomId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join('')
const digest = async (text) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('')
const transport = { identity: undefined, socket: null }

function sendText(text) {
  const socket = transport.socket
  if (socket?.readyState !== WebSocket.OPEN) return false
  // A large backlog means even the best-effort animation patches are stale.
  // Reconnect from the server's last confirmed revision rather than queueing indefinitely.
  if (socket.bufferedAmount > 1024 * 1024) {
    socket.close(4000)
    return false
  }
  socket.send(text)
  return true
}
function post(data, to) {
  return sendText(JSON.stringify(to ? { kind: 'direct', to, data } : data))
}

export { digest, randomId, transport, post, sendText }
