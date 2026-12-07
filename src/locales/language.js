import englishLabels from './en.json'
import { readStore } from '../storage/store.ts'

// Only built-in labels are translated. Names, chat, saved data and room messages stay intact.
const languageKey = 'pokemon-dice-race:language'
function browserLanguage() {
  const preferred = navigator.languages?.length ? navigator.languages : [navigator.language]
  for (const tag of preferred) {
    const code = tag?.split('-')[0].toLowerCase()
    if (code === 'ko' || code === 'en') return code
  }
  return 'en'
}
const savedLanguage = readStore('localStorage', languageKey)
const preference = { languageMode: ['ko', 'en'].includes(savedLanguage) ? savedLanguage : 'auto' }
function selectedLanguage() {
  return preference.languageMode === 'auto' ? browserLanguage() : preference.languageMode
}
const locale = { english: selectedLanguage() === 'en' }
const translations = englishLabels
function ui(text) {
  return locale.english ? (translations[text] ?? text) : text
}
// Bind static interface text before any player content is rendered.
const staticLabels = []
function bindLabels(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const original = node.data,
      key = original.trim()
    if (Object.hasOwn(translations, key))
      staticLabels.push(() => {
        node.data = original.replace(key, ui(key))
      })
  }
  for (const el of root.querySelectorAll('[aria-label],[placeholder],[alt],[aria-roledescription]')) {
    for (const attr of ['aria-label', 'placeholder', 'alt', 'aria-roledescription']) {
      const key = el.getAttribute(attr)
      if (Object.hasOwn(translations, key)) staticLabels.push(() => el.setAttribute(attr, ui(key)))
    }
  }
}
function updateLabels() {
  document.documentElement.lang = locale.english ? 'en' : 'ko'
  for (const update of staticLabels) update()
}
for (const selector of ['title', '#bootScreen', 'main', '#matchDialog', '#rulesTemplate', '#trainerCap']) {
  const node = document.querySelector(selector)
  if (node) bindLabels(node.content ?? node)
}
updateLabels()

export { browserLanguage, languageKey, locale, preference, selectedLanguage, ui, updateLabels }
