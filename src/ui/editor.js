// Use plain text for mobile chat. The browser can still show its own AutoFill controls.
// Keep the native input on desktop and as a fallback for older mobile browsers.
const originalChatInput = document.getElementById('chatInput')
const chatLimitChars = originalChatInput.maxLength
const touchApple =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const android = navigator.userAgentData?.platform === 'Android' || /Android/i.test(navigator.userAgent)
if (touchApple || android) {
  const editor = document.createElement('div')
  originalChatInput.form.autocomplete = 'off'
  for (const field of [originalChatInput, editor]) {
    field.setAttribute('autocorrect', 'off')
    field.setAttribute('autocapitalize', 'off')
    field.spellcheck = false
  }
  editor.setAttribute('contenteditable', 'plaintext-only')
  if (editor.contentEditable === 'plaintext-only') {
    for (const attr of ['id', 'aria-label', 'placeholder', 'enterkeyhint'])
      editor.setAttribute(attr, originalChatInput.getAttribute(attr))
    editor.setAttribute('role', 'textbox')
    editor.setAttribute('aria-multiline', 'false')
    editor.setAttribute('aria-autocomplete', 'none')
    editor.setAttribute('inputmode', 'text')
    originalChatInput.replaceWith(editor)
  }
}

export { android, chatLimitChars, originalChatInput, touchApple }
