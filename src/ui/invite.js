import { ui } from '../locales/language.js'
import { openDialog } from './dialog.js'
import { body, byId, play } from './elements.js'
import { bootScreen, bootRetry, bootTimeout } from './boot.ts'

export function waitForCreate() {
  document.body.classList.add('atHome')
  return new Promise((resolve) => {
    play.addEventListener(
      'click',
      () => {
        document.body.classList.add('creating')
        play.disabled = true
        play.firstElementChild.textContent = '…'
        resolve()
      },
      { once: true },
    )
  })
}

export function setupInviteLink(url) {
  const button = byId('copyInvite')
  let timer
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(url)
      button.classList.add('copied')
      button.lastElementChild.textContent = ui('복사 완료')
      clearTimeout(timer)
      timer = setTimeout(() => {
        button.classList.remove('copied')
        button.lastElementChild.textContent = ui('초대 링크 복사')
      }, 1800)
    } catch {
      // Restricted clipboard access (including some in-app browsers).
      openDialog(ui('초대 링크 복사'))
      const field = document.createElement('input')
      field.className = 'invite-url'
      field.readOnly = true
      field.value = url
      field.setAttribute('aria-label', ui('초대 링크'))
      field.onclick = () => field.select()
      body.append(field)
      field.focus()
      field.select()
    }
  }
}

export function showEntryError(text) {
  clearTimeout(bootTimeout)
  if (!bootScreen.isConnected) document.body.prepend(bootScreen)
  document.body.classList.add('booting')
  document.querySelector('main').inert = true
  byId('bootStatus').textContent = ui(text)
  bootRetry.hidden = false
  const home = byId('bootHome')
  home.hidden = !location.hash
  home.onclick = () => location.replace(location.pathname + location.search)
}
