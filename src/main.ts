import { bootRetry, bootTimeout } from './ui/boot.ts'
import './ui/viewport.js'
import './ui/editor.js'

// The mobile editor must exist before binding translated text and chat events.
import('./start.js').catch((error) => {
  clearTimeout(bootTimeout)
  bootRetry.hidden = false
  console.error('Unable to start the stadium', error)
})
