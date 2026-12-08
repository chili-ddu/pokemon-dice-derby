// Only the invitation fragment goes in the user-facing link.
const invitation = /^#room=([0-9a-f]{32})$/
export const recoveryMs = 30_000
export const joinTimeoutMs = 15_000

export function parseInvitation(hash: string) {
  if (!hash) return { kind: 'home' } as const
  const token = invitation.exec(hash)?.[1]
  return token ? ({ kind: 'join', token } as const) : ({ kind: 'invalid' } as const)
}

export function invitationUrl(href: string, token: string) {
  const url = new URL(href)
  url.search = ''
  url.hash = 'room=' + token
  return url.href
}

export async function roomAddress(origin: string, path: string, token: string) {
  const root = path.replace(/index\.html$/, '')
  const bytes = new TextEncoder().encode(origin + root + '#room=' + token)
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return (
    'derby-v2-' +
    Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 32)
  )
}

export const grace = 5000
export const maxPeople = 24
