import { locale } from '../locales/language.js'
import { element } from './dom.js'
import { actions, body, byId, modal, picker, spotList } from './elements.js'
import { dismissPicker } from './picker.js'

// Only dialogs with a visible close button allow manual dismissal.
function wireDialog(dialog, closeButton, dismiss) {
  closeButton.onclick = dismiss
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault()
    if (!closeButton.hidden) dismiss()
  })
  // Older browsers lack native backdrop dismissal. Require both ends of a tap outside.
  if ('closedBy' in dialog) return
  let outsidePointer = null
  function outside(e) {
    if (!dialog.open || closeButton.hidden) return false
    const rect = dialog.getBoundingClientRect()
    return (
      e.clientX < rect.left || e.clientX >= rect.right || e.clientY < rect.top || e.clientY >= rect.bottom
    )
  }
  // Suppress the compatibility click on controls uncovered by a touch release.
  dialog.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 1 && outside(e.touches[0]) && e.cancelable) e.preventDefault()
    },
    { passive: false },
  )
  dialog.addEventListener('pointerdown', (e) => {
    outsidePointer = e.isPrimary && e.button === 0 && outside(e) ? e.pointerId : null
  })
  dialog.addEventListener('pointercancel', () => {
    outsidePointer = null
  })
  dialog.addEventListener('pointerup', (e) => {
    const dismissTap = outsidePointer === e.pointerId && outside(e)
    outsidePointer = null
    if (dismissTap) dismiss()
  })
}
const dialogClose = byId('dialogClose')
function openDialog(title, { dismissible = true } = {}) {
  dismissPicker()
  dialogClose.hidden = !dismissible
  modal.setAttribute('closedby', dismissible ? 'any' : 'none')
  if (dismissible) dialogClose.setAttribute('aria-label', title + (locale.english ? ' · Close' : ' 닫기'))
  modal.classList.toggle('dismissible', dismissible)
  byId('nicknameForm').hidden = true
  byId('dialogTitle').textContent = title
  body.replaceChildren()
  actions.replaceChildren()
  if (!modal.open) modal.showModal()
  body.parentElement.parentElement.scrollTop = 0
}
function info(text) {
  body.append(element('p', text))
}
function initDialog() {
  document.addEventListener('click', (e) => {
    if (
      !picker.hidden &&
      !e.target.closest('#tokenPicker, .travelling-card, #spotList .spot, #spotList .finish-bet')
    )
      dismissPicker()
  })
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || picker.hidden || modal.open || e.defaultPrevented) return
    const button = spotList.querySelector('[aria-expanded=true]')
    dismissPicker()
    button?.focus({ preventScroll: true })
  })
  wireDialog(modal, dialogClose, () => modal.close())
}

export { info, initDialog, openDialog }
