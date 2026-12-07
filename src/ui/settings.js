import { timing } from '../game/rules.ts'
import { putStore, readStore } from '../storage/store.ts'
import { teamWalks } from '../assets/sprites.js'
import { audioEnabled, betBellTimes, setAudioEnabled } from '../audio/sound.js'
import { entrants, teams } from '../data/entrants.js'
import { vipCatalog } from '../data/trainers.js'
import { trayMotion } from '../dice/tray.js'
import { raceState } from '../game/raceState.js'
import { gameState } from '../game/state.js'
import {
  browserLanguage,
  languageKey,
  locale,
  preference,
  selectedLanguage,
  ui,
  updateLabels,
} from '../locales/language.js'
import { introState } from '../stadium/intro.js'
import { formAt, lanes, liveFace } from '../stadium/runners.js'
import { cameraState } from '../stadium/state.js'
import { mapView, reduce, remaining } from '../stadium/track.js'
import { defaultNickname } from '../storage/profile.js'
import { energyMark, paintBets, renderSpots } from './board.js'
import { lobbyControls } from './chat.js'
import { renderRankHeadings } from './common.js'
import { openDialog } from './dialog.js'
import { element } from './dom.js'
import { body, byId, detail, nick, spotList, statusText } from './elements.js'
import { crownPassPreview } from './host.js'
import { updateTrayLabel } from './layout.js'
import { chairChip, guestTip, renderHall } from './lobby.js'
import { recordsDialog } from './records.js'
import { drawVip } from './trainers.js'

// Theme is local to this browser. Room snapshots and game saves never carry it.
const themeKey = 'pokemon-dice-race:theme'
const themeNames = new Map([
  ['dex', '도감'],
  ['picnic', '피크닉'],
  ['stadium', '스타디움'],
  ['league', '리그'],
])
function applyTheme(value) {
  const theme = themeNames.has(value) ? value : 'dex'
  const root = document.documentElement
  if (root.dataset.theme === theme) return
  root.dataset.theme = theme
  for (const sheet of document.querySelectorAll('link[data-themes]')) {
    sheet.media = sheet.dataset.themes.split(' ').includes(theme) ? 'all' : 'not all'
  }
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root)
    .getPropertyValue('--gear')
    .trim()
  // Swap artwork only. Keep the animated dice, roster, and chat connected.
  const art = byId('art-' + theme).content
  trayMotion.querySelector('.tray-shell').replaceWith(art.querySelector('.tray-shell').cloneNode(true))
  byId('swipeCue').replaceWith(art.querySelector('#swipeCue').cloneNode(true))
  for (const node of document.querySelectorAll('[data-decoration]')) {
    node.remove()
  }
  for (const graphic of art.querySelectorAll('[data-decoration]')) {
    byId(graphic.dataset.decoration).prepend(graphic.cloneNode(true))
  }
}
function openRulesDialog() {
  openDialog(ui('게임 방법'))
  const guide = byId('rulesTemplate').content.firstElementChild.cloneNode(true)
  for (const part of guide.querySelectorAll('[lang]'))
    if (part.lang !== document.documentElement.lang) part.remove()
  // Illustrate the spectator host and blue player from the sample roster only.
  guide.querySelector('.rule-transfer').append(crownPassPreview(chairChip(8), chairChip(1)))
  const examples = guide.querySelector('.rule-trainers')
  for (const effect of ['late', 'extra']) {
    const id = vipCatalog.findIndex((card) => card.effect === effect)
    examples.append(drawVip(element('div'), id, 0))
  }
  for (const team of Object.values(teams)) {
    const item = element('span'),
      icon = energyMark(team)
    icon.alt = ''
    item.append(
      icon,
      ui(team.bonus ? team.name : '따라큐'),
      element('b', team.bonus ? '+' + team.bonus + (locale.english ? '' : '칸') : ui('없음')),
    )
    guide.querySelector('.rule-bonuses').append(item)
  }
  for (const node of guide.querySelectorAll('[data-seconds]'))
    node.textContent = timing[node.dataset.seconds] / 1000 + (locale.english ? 's' : '초')
  for (const bell of guide.querySelectorAll('[data-bell]'))
    bell.textContent = betBellTimes[bell.dataset.bell].length + (locale.english ? ' rings' : '번')
  // Use the real Pikachu win spot, without touching a player's chips or bonuses.
  const spot = gameState.match.slots.get('r2-0'),
    chips = guide.querySelector('.rule-chips')
  const math = guide.querySelector('.rule-math')
  function preview(value) {
    const { mult, gain, loss } = gameState.match.betPoints({ cards: [] }, spot, { value })
    guide.querySelector('.rule-board .placed-chip').textContent = value
    math.querySelector('strong').textContent =
      (locale.english ? 'Hit ' : '적중 ') + value + ' × ' + mult + ' = ' + gain + 'pt'
    math.querySelector('span').textContent = (locale.english ? 'Miss −' : '실패 −') + loss + 'pt'
    for (const button of chips.children)
      button.setAttribute('aria-pressed', String(button.value === String(value)))
  }
  for (const value of [2, 3, 4, 5]) {
    const button = element('button')
    button.type = 'button'
    button.value = value
    button.setAttribute('aria-label', value + (locale.english ? ' chip' : ' 칩'))
    button.append(element('span', value, 'placed-chip'))
    button.onclick = () => preview(value)
    chips.append(button)
  }
  preview(3)
  const pages = guide.querySelector('.rule-pages'),
    slides = [...pages.children]
  const nav = guide.querySelector('.rule-nav')
  const dots = slides.map((page, i) => {
    const dot = element('button')
    dot.type = 'button'
    dot.setAttribute(
      'aria-label',
      i + 1 + (locale.english ? '. ' : '페이지 ') + page.getAttribute('aria-label'),
    )
    dot.onclick = () => show(i)
    nav.append(dot)
    return dot
  })
  const heading = guide.querySelector('.rule-head h3'),
    count = guide.querySelector('.rule-head span')
  let current = document.body.classList.contains('inHall') ? 0 : 1,
    start = null
  function show(index) {
    if (index < 0 || index >= slides.length) return
    const direction = Math.sign(index - current)
    const keepFocus = pages.contains(document.activeElement)
    current = index
    slides.forEach((page, i) => (page.hidden = i !== current))
    const page = slides[current]
    heading.textContent = page.getAttribute('aria-label')
    count.textContent = current + 1 + ' / ' + slides.length
    dots.forEach((dot, i) => dot.setAttribute('aria-current', i === current ? 'page' : 'false'))
    page.scrollTop = 0
    if (keepFocus) page.focus({ preventScroll: true })
    if (direction && !reduce.matches)
      page.animate(
        [
          { transform: 'translateX(' + -direction * 42 + 'px)', opacity: 0.4 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 210, easing: 'ease-out' },
      )
  }
  guide.onkeydown = (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    if (e.repeat) return
    show(current + (e.key === 'ArrowRight' ? 1 : -1))
    if (nav.contains(e.target)) dots[current].focus({ preventScroll: true })
  }
  // Keep vertical scrolling native. A rightward swipe advances one page.
  pages.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return
    start = { id: e.pointerId, x: e.clientX, y: e.clientY }
    if (!e.target.closest('button')) pages.setPointerCapture(e.pointerId)
  }
  pages.onpointercancel = (e) => {
    if (start?.id === e.pointerId) start = null
  }
  pages.onpointerup = (e) => {
    if (start?.id !== e.pointerId) return
    const dx = e.clientX - start.x,
      dy = e.clientY - start.y
    start = null
    if (Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy) * 1.25) show(current + Math.sign(dx))
  }
  show(current)
  body.append(guide)
}
function openThemeDialog() {
  openDialog(ui('설정'))
  const preferences = element('div', undefined, 'preferences')
  for (const [key, title] of [
    ['music', '배경음'],
    ['effects', '효과음'],
  ]) {
    const label = element('label', ui(title))
    const input = element('input')
    input.type = 'checkbox'
    input.name = key
    input.setAttribute('role', 'switch')
    input.checked = audioEnabled[key]
    input.onchange = () => setAudioEnabled(key, input.checked)
    label.append(input)
    preferences.append(label)
  }
  const language = element('select')
  language.name = 'language'
  const autoLabel =
    (locale.english ? 'Auto' : '자동') + ' (' + (browserLanguage() === 'ko' ? '한국어' : 'English') + ')'
  language.append(new Option(autoLabel, 'auto'), new Option('한국어', 'ko'), new Option('English', 'en'))
  language.value = preference.languageMode
  language.onchange = () => {
    preference.languageMode = language.value
    putStore('localStorage', languageKey, preference.languageMode)
    const nextLanguage = selectedLanguage()
    if (nextLanguage === document.documentElement.lang) return
    locale.english = nextLanguage === 'en'
    updateLabels()
    renderRankHeadings()
    introState.featured = -1
    updateTrayLabel()
    if (!raceState.rolls) {
      statusText.textContent = locale.english ? 'Get ready!' : '출발 준비!'
      detail.textContent = locale.english
        ? 'The dice total picks the racer.'
        : '주사위 두 개의 합으로 달릴 선수가 정해져.'
    }
    mapView.setAttribute(
      'aria-label',
      ui(
        cameraState.wide
          ? introState.introActive
            ? '선수 소개로 돌아가기'
            : '선두권 중계로 돌아가기'
          : '경기장 전체 보기',
      ),
    )
    for (const lane of lanes) {
      const name = ui(formAt(lane)[2])
      lane.figure.alt = name
      lane.slot.firstElementChild.setAttribute(
        'aria-label',
        entrants[lane.index][0].replace(',', locale.english ? ' or ' : ' 또는 '),
      )
      lane.img.alt = name + (locale.english ? ' · Remaining ' : ' 남은 거리 ') + remaining(lane.steps)
      if (lane.index === raceState.previous) liveFace.alt = name
    }
    if (document.body.classList.contains('inHall')) {
      lobbyControls()
      renderHall()
    } else {
      const top = spotList.scrollTop
      renderSpots()
      paintBets()
      spotList.scrollTop = top
    }
    openThemeDialog()
    body.querySelector('select').focus({ preventScroll: true })
  }
  const languageRow = element('label', ui('언어'))
  languageRow.append(language)
  preferences.append(languageRow)
  body.append(preferences)
  const grid = element('fieldset', undefined, 'theme-grid')
  grid.append(element('legend', ui('테마')))
  for (const [id, name] of themeNames) {
    const label = element('label', undefined, 'theme-option')
    const input = element('input')
    input.type = 'radio'
    input.name = 'theme'
    input.value = id
    input.setAttribute('aria-label', ui(name))
    input.checked = document.documentElement.dataset.theme === id
    input.onchange = () => {
      if (!input.checked) return
      applyTheme(id)
      putStore('localStorage', themeKey, id)
    }
    const tile = element('span', undefined, 'theme-tile')
    const art = element('span', undefined, 'theme-art ' + id)
    art.setAttribute('aria-hidden', 'true')
    const image = element('img')
    image.alt = ''
    image.src = teamWalks[25].frames[0]
    art.append(image)
    if (id === 'picnic') {
      const flowers = byId('themeFlowers').content
      art.append(flowers.cloneNode(true), flowers.cloneNode(true))
    }
    tile.append(art, element('span', ui(name), 'theme-label'))
    label.append(input, tile)
    grid.append(label)
  }
  body.append(grid)
  const credit = element('a', ui('제작 정보 및 이미지·음원 출처'))
  credit.href = 'https://github.com/chili-ddu/pokemon-dice-derby#credits'
  credit.rel = 'noopener noreferrer'
  credit.target = '_blank'
  credit.style.cssText = 'display:block;text-align:center;font-size:12px;color:inherit;margin-top:12px'
  body.append(credit)
}
function initSettings() {
  byId('rulesButton').onclick = openRulesDialog
  byId('themeGear').onclick = openThemeDialog
  applyTheme(readStore('localStorage', themeKey))
  byId('recordTools').onpointerdown = (e) => e.stopPropagation()
  byId('hideGuestTip').onclick = () => {
    guestTip.guestTipDismissed = true
    byId('guestTip').hidden = true
  }
  byId('editGuest').onclick = byId('myRecords').onclick = () => {
    recordsDialog()
    if (!nick.form.hidden && nick.value === defaultNickname) {
      nick.focus()
      nick.select()
    }
  }
}

export { initSettings }
