// Load Cloudflare only after CREATE. Invite links and reconnects never need a challenge.
export function creationChallenge(sitekey = import.meta.env.VITE_TURNSTILE_SITE_KEY) {
  if (!sitekey) return Promise.reject(Error('Missing Turnstile site key'))
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    const panel = document.createElement('div')
    panel.style.cssText =
      'position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:#0005'
    const target = document.createElement('div')
    panel.append(target)
    let widget,
      done = false
    const finish = (token) => {
      if (done) return
      done = true
      clearTimeout(timer)
      if (widget != null) window.turnstile.remove(widget)
      panel.remove()
      script.remove()
      if (token)
        resolve(
          'ts-' +
            Array.from(new TextEncoder().encode(token), (b) => b.toString(16).padStart(2, '0')).join(''),
        )
      else reject(Error('Turnstile verification failed'))
    }
    const timer = setTimeout(() => finish(), 120000)
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.onerror = () => finish()
    script.onload = () => {
      if (done) return
      try {
        // The dynamically inserted script is already loaded. ready() rejects async scripts.
        widget = window.turnstile.render(target, {
          sitekey,
          action: 'create_room',
          size: 'compact',
          callback: finish,
          'error-callback': (code) => {
            console.warn('Turnstile verification failed', code)
            finish()
          },
          'expired-callback': () => finish(),
          'timeout-callback': () => finish(),
        })
      } catch (error) {
        console.warn('Turnstile initialization failed', error?.code)
        finish()
      }
    }
    document.body.append(panel)
    document.head.append(script)
  })
}
