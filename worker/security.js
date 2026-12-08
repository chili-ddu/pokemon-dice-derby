export const roomLimit = 10
export const idleMs = 10 * 60 * 1000

export async function verifyChallenge(env, encoded, ip, request = fetch) {
  if (!env.TURNSTILE_SECRET_KEY || !/^ts-(?:[0-9a-f]{2}){1,2048}$/.test(encoded)) return false
  const token = new TextDecoder().decode(
    Uint8Array.from(encoded.slice(3).match(/../g), (b) => parseInt(b, 16)),
  )
  try {
    const response = await request('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(6000),
    })
    if (!response.ok) return false
    const result = await response.json()
    return (
      result.success === true &&
      result.hostname === new URL(env.SITE_ORIGIN).hostname &&
      result.action === 'create_room'
    )
  } catch {
    return false
  }
}
