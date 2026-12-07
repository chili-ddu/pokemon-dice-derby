import { roomKey } from '../storage/keys.ts'
import { putStore, readStore, removeStored } from '../storage/store.ts'
import { playEffect } from '../audio/sound.js'
import { diceTray } from '../dice/tray.js'
import { ui } from '../locales/language.js'
import { handleAction } from '../network/actions.js'
import { isLeader, members, session } from '../network/session.js'
import { multicast, post } from '../network/sync.js'
import { transport } from '../network/transport.js'
import { caption } from '../stadium/intro.js'
import { element } from './dom.js'
import { android, chatLimitChars, touchApple } from './editor.js'
import { board, byId, panel, play } from './elements.js'
import {
  chatFeed,
  chatInput,
  chatKeyboard,
  chatSend,
  chatWindow,
  compactAddress,
  composerLayout,
  dismissChatKeyboard,
  finishComposer,
  installedGame,
  iphoneChrome,
  nativeAccessory,
  positionComposer,
  raceChat,
  restoreComposer,
} from './keyboard.js'
import { boards, syncTrayInput } from './layout.js'
import { chairChip, chairOf, seatChip } from './lobby.js'
import { viewport } from './viewport.js'

// Chat travels once through the host, outside the saved race and room snapshots.
function lobbyControls() {
  syncTrayInput()
  panel.inert = false
  panel.setAttribute('aria-label', ui('대기실 채팅'))
}
function chatText(value) {
  return typeof value === 'string'
    ? value
        .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '')
        .trim()
        .slice(0, chatLimitChars)
        .replace(/[\uD800-\uDBFF]$/, '')
    : ''
}
// Show the local line immediately. The host's copy confirms delivery.
const pendingChats = new Map()
const chatDisplayMs = 15000,
  chatLimit = 100,
  chatLifetime = 60 * 60 * 1000
let chatSequence = 0,
  lastChatSound = -Infinity
// Local to this tab and player. Do not put the transcript in shared snapshots.
let chatHistory = []
const chatClock = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
function pruneChat(now = Date.now()) {
  let count = Math.max(0, chatHistory.length - chatLimit)
  while (count < chatHistory.length && chatHistory[count].at <= now - chatLifetime) count++
  if (!count) return false
  chatHistory.splice(0, count)
  if (!historyList.hidden) for (let i = 0; i < count; i++) historyList.firstElementChild?.remove()
  return true
}
function persistChat() {
  if (!session.me) return
  pruneChat()
  const key = roomKey + ':chat:' + session.me
  if (chatHistory.length) putStore('sessionStorage', key, chatHistory)
  else removeStored('sessionStorage', key)
}
function restoreChatHistory() {
  const saved = readStore('sessionStorage', roomKey + ':chat:' + session.me)
  const now = Date.now()
  if (Array.isArray(saved))
    chatHistory = saved
      .slice(-chatLimit)
      .filter(
        (m) =>
          m &&
          typeof m.name === 'string' &&
          typeof m.text === 'string' &&
          Number.isFinite(m.at) &&
          m.at > now - chatLifetime &&
          m.at <= now,
      )
  persistChat()
  window.addEventListener('pagehide', persistChat)
}
function historyItem(m) {
  const item = element('li'),
    head = element('header')
  if (m.chair != null) head.append(chairChip(m.chair))
  head.append(element('strong', m.name))
  if (m.mine) head.append(element('small', ui('나')))
  if (m.chair == null) head.append(element('small', ui('관전')))
  const time = element('time', chatClock.format(m.at))
  item.classList.toggle('unconfirmed', !!m.unconfirmed)
  item.append(head, element('bdi', m.text), time)
  return item
}
const chatToggle = byId('chatHistoryButton'),
  historyList = byId('chatHistory')
const atLatestChat = () => historyList.scrollHeight - historyList.scrollTop - historyList.clientHeight < 12
let followingChat = true
function expandChat(open) {
  if (open === !historyList.hidden) return
  chatToggle.setAttribute('aria-expanded', String(open))
  chatToggle.setAttribute('aria-label', open ? ui('채팅 기록 접기') : ui('채팅 기록 펼치기'))
  historyList.hidden = !open
  board.inert = open
  syncTrayInput()
  play.inert = open
  if (open) {
    pruneChat()
    followingChat = true
    historyList.replaceChildren(...chatHistory.map(historyItem))
    historyList.scrollTop = historyList.scrollHeight
  } else historyList.replaceChildren()
}
function recordChat(message) {
  if (!historyList.hidden) followingChat = message.mine || atLatestChat()
  chatHistory.push(message)
  pruneChat(message.at)
  if (historyList.hidden) return
  historyList.append(historyItem(message))
  if (followingChat) historyList.scrollTop = historyList.scrollHeight
}
function markChatDelivery(row, unconfirmed) {
  row.classList.toggle('unconfirmed', unconfirmed)
  // An acknowledgement can arrive after earlier messages have aged out.
  const index = chatHistory.indexOf(row.message)
  if (index < 0) return
  row.message.unconfirmed = unconfirmed
  historyList.children[index]?.classList.toggle('unconfirmed', unconfirmed)
}
function fitChat() {
  const lobby = document.body.classList.contains('inHall')
  // Measure wrapped lines from the bottom. Unexpired race messages can come
  // back into view when the player expands the track.
  let first = chatFeed.lastElementChild
  while (first?.previousElementSibling && first.previousElementSibling.offsetTop >= 0)
    first = first.previousElementSibling
  const inset = first ? Math.max(0, first.offsetTop) : 0
  chatFeed.style.clipPath = inset ? 'inset(' + inset + 'px 0 0)' : ''
  if (!lobby) return
  const height = chatFeed.offsetHeight - inset
  board.style.setProperty('--feed-height', height + 'px')
  board.classList.toggle(
    'chat-tight',
    height > 0 && height + caption.offsetHeight + 58 > board.clientHeight,
  )
}
const chatLayout = new ResizeObserver(fitChat)
function clearChat() {
  expandChat(false)
  pendingChats.clear()
  chatFeed.replaceChildren()
  resetChatInput()
  chatFeed.style.clipPath = ''
  board.classList.remove('chat-tight')
}
function showChat(d) {
  if (!session.room || session.room.gameId !== d.game) return
  const sender = members().find((p) => p.id === d.sender),
    text = chatText(d.text)
  if (!sender || !text) return
  if (d.sender === session.me && pendingChats.has(d.seq)) {
    markChatDelivery(pendingChats.get(d.seq), false)
    pendingChats.delete(d.seq)
    return
  }
  const row = element('div', undefined, 'chat-line'),
    name = element('b', sender.name)
  const seat = session.room.seats.indexOf(sender)
  if (seat >= 0) name.prepend(seatChip(seat))
  row.append(name, element('bdi', text))
  row.message = {
    name: sender.name,
    chair: seat >= 0 ? chairOf(seat) : null,
    mine: sender.id === session.me,
    text,
    at: Date.now(),
  }
  recordChat(row.message)
  if (chatFeed.childElementCount >= chatLimit) chatFeed.firstElementChild.remove()
  chatFeed.append(row)
  // Sent and received messages share one sound per burst. Delivery echoes return above.
  const now = performance.now()
  if (now - lastChatSound >= 1000 && playEffect('chat', 0.43)) lastChatSound = now
  fitChat()
  setTimeout(() => {
    if (row.isConnected) {
      row.remove()
      fitChat()
    }
  }, chatDisplayMs)
  return row
}
const chatGate = new WeakMap()
let chatUnlock = 0,
  chatReadyAt = 0
function relayChat(sender, d) {
  const text = chatText(d.text)
  if (!text || d.game !== session.room.gameId) return
  const now = performance.now()
  if (now < (chatGate.get(sender) ?? 0)) return
  chatGate.set(sender, now + 600)
  const message = { kind: 'chat', game: session.room.gameId, sender: sender.id, text }
  if (Number.isSafeInteger(d.seq)) message.seq = d.seq
  showChat(message)
  multicast(message)
}
function chatValue() {
  return chatInput.isContentEditable ? chatInput.textContent : chatInput.value
}
function resetChatInput() {
  if (chatInput.isContentEditable) chatInput.replaceChildren()
  else chatInput.value = ''
  chatSend.disabled = true
}
function syncChatInput() {
  if (chatInput.isContentEditable) {
    const raw = chatInput.textContent
    const line = raw
      .replace(/[\r\n]+/g, ' ')
      .slice(0, chatLimitChars)
      .replace(/[\uD800-\uDBFF]$/, '')
    if (raw !== line || (!line && chatInput.firstChild)) {
      chatInput.textContent = line
      if (document.activeElement === chatInput) {
        const selection = window.getSelection()
        selection.selectAllChildren(chatInput)
        selection.collapseToEnd()
      }
    }
  }
  chatSend.disabled = performance.now() < chatReadyAt || !chatText(chatValue())
}
let chatComposing = false
function submitChatLine(e) {
  e.preventDefault()
  if (!chatComposing && !e.isComposing && e.keyCode !== 229 && !chatSend.disabled) raceChat.requestSubmit()
}
function initChat() {
  // Prevent Safari from scrolling the entire game to center the caret on
  // first tap. Once focused, leave cursor placement and selection native.
  if (touchApple)
    chatInput.addEventListener(
      'touchend',
      (e) => {
        if (!e.cancelable || e.touches.length || document.activeElement === chatInput) return
        e.preventDefault()
        chatInput.focus({ preventScroll: true })
      },
      { passive: false },
    )
  chatInput.addEventListener('focus', () => {
    if (viewport.chatViewport) {
      clearTimeout(viewport.chatViewport.cleanup)
      viewport.chatViewport.closing = viewport.chatViewport.restoring = false
      positionComposer()
      return
    }
    if (!navigator.maxTouchPoints && matchMedia('(pointer:fine)').matches) return
    const height = innerHeight
    viewport.chatViewport = {
      width: document.documentElement.clientWidth,
      height,
      installed: installedGame(),
      trackHeight: null,
      pan: 0,
      overlay: chatKeyboard?.overlaysContent,
    }
    document.documentElement.style.setProperty('--chat-screen', height + 'px')
    viewport.chatViewport.pinned = touchApple || android || viewport.chatViewport.installed
    viewport.chatViewport.accessory = viewport.chatViewport.installed
      ? 0
      : iphoneChrome
        ? 44
        : nativeAccessory
          ? 40
          : compactAddress
            ? 16
            : 0
    document.documentElement.classList.toggle('pinned-chat', viewport.chatViewport.pinned)
    document.documentElement.classList.add('typing-chat')
    if (chatKeyboard) chatKeyboard.overlaysContent = true
    for (const node of [diceTray, raceChat]) composerLayout.observe(node)
    positionComposer()
  })
  chatInput.addEventListener('blur', () => {
    if (!viewport.chatViewport) return
    viewport.chatViewport.closing = true
    // WebKit can suspend rendering during dismissal. Start the return slide
    // when the viewport grows again, with a fallback for missing resize events.
    viewport.chatViewport.cleanup = setTimeout(restoreComposer, 450)
    positionComposer()
  })
  boards.addEventListener('transitionend', (e) => {
    if (
      e.target === boards &&
      e.propertyName === (viewport.splitView ? 'padding-bottom' : 'grid-template-rows')
    )
      finishComposer()
  })
  for (const target of [window, chatWindow]) target?.addEventListener('resize', positionComposer)
  for (const target of [window, chatWindow])
    target?.addEventListener('scroll', positionComposer, { passive: true })
  chatKeyboard?.addEventListener('geometrychange', positionComposer)
  for (const event of ['pointerdown', 'touchmove', 'wheel', 'click']) {
    boards.addEventListener(event, dismissChatKeyboard, { capture: true, passive: true })
  }
  // Keep the keyboard open through a send or history button click.
  raceChat.addEventListener('mousedown', (e) => {
    if (viewport.chatViewport && e.target.closest('button')) e.preventDefault()
  })
  lobbyControls()
  chatFeed.style.setProperty('--chat-duration', chatDisplayMs + 'ms')
  historyList.addEventListener('scroll', () => {
    if (!historyList.hidden) followingChat = atLatestChat()
  })
  new ResizeObserver(() => {
    if (!historyList.hidden && followingChat) historyList.scrollTop = historyList.scrollHeight
  }).observe(historyList)
  chatToggle.onclick = () => expandChat(historyList.hidden)
  boards.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !historyList.hidden) {
      e.preventDefault()
      expandChat(false)
      chatToggle.focus({ preventScroll: true })
    }
  })
  chatLayout.observe(chatFeed)
  chatLayout.observe(board)
  chatLayout.observe(caption)
  chatInput.addEventListener('compositionstart', () => {
    chatComposing = true
  })
  chatInput.addEventListener('compositionend', () => {
    chatComposing = false
    syncChatInput()
  })
  chatInput.oninput = (e) => {
    if (chatComposing || e.isComposing)
      chatSend.disabled = performance.now() < chatReadyAt || !chatText(chatValue())
    else syncChatInput()
  }
  chatInput.onkeydown = (e) => {
    if (e.key !== 'Enter') return
    if (chatComposing || e.isComposing) {
      e.preventDefault()
      return
    }
    // Android may report 229 for the Send key. Let beforeinput handle that case.
    if (chatInput.isContentEditable && e.keyCode === 229) return
    if (chatInput.isContentEditable) submitChatLine(e)
    else if (e.keyCode === 229) e.preventDefault()
  }
  // Some mobile keyboards send only beforeinput when their Send key is tapped.
  chatInput.onbeforeinput = (e) => {
    if (!chatInput.isContentEditable) return
    if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') {
      submitChatLine(e)
      return
    }
    if (
      !chatComposing &&
      !e.isComposing &&
      e.inputType === 'insertText' &&
      chatValue().length >= chatLimitChars &&
      window.getSelection().isCollapsed
    )
      e.preventDefault()
  }
  raceChat.onsubmit = (e) => {
    e.preventDefault()
    const text = chatText(chatValue())
    if (!text || !session.room || performance.now() < chatReadyAt) return
    const d = { kind: 'chat', game: session.room.gameId, text, seq: ++chatSequence }
    if (!session.connected || session.room.handoff || (!isLeader() && !post(transport.link, d))) {
      return
    }
    if (isLeader()) handleAction(session.me, d)
    else {
      const row = showChat({ ...d, sender: session.me })
      if (row) {
        pendingChats.set(d.seq, row)
        setTimeout(() => {
          if (pendingChats.has(d.seq)) markChatDelivery(row, true)
        }, 3500)
        setTimeout(() => pendingChats.delete(d.seq), 15000)
      }
    }
    chatReadyAt = performance.now() + 800
    clearTimeout(chatUnlock)
    chatUnlock = setTimeout(() => {
      chatReadyAt = 0
      if (!chatComposing) syncChatInput()
    }, 810)
    resetChatInput()
  }
}

export {
  clearChat,
  expandChat,
  initChat,
  lobbyControls,
  persistChat,
  relayChat,
  restoreChatHistory,
  showChat,
}
