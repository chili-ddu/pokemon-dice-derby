import { session } from './session.js'
import { post } from './transport.js'

export function sendAction(data) {
  return session.connected && post(data)
}
