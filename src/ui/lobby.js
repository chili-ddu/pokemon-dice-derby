import {
  armBell,
  audioEnabled,
  bellContext,
  clearEffects,
  cue,
  cueRaceAudio,
  effects,
  playEffect,
  stopRaceAudio,
} from '../audio/sound.js'
import { stadiumBots } from '../data/bots.js'
import { trayMotion } from '../dice/tray.js'
import { BettingMatch } from '../game/betting.js'
import { setAuto, startRound } from '../game/race.js'
import { raceClock, raceState, throwState } from '../game/raceState.js'
import { clearIntermission } from '../game/rounds.js'
import { gameState } from '../game/state.js'
import { locale, ui } from '../locales/language.js'
import { sendAction } from '../network/actions.js'
import { handoffState } from '../network/handoff.js'
import { connection, isLeader, members, mySeat, myself, queueAt, session } from '../network/session.js'
import { broadcast } from '../network/sync.js'
import { randomId, transport } from '../network/transport.js'
import { frameTrack, photoFrame } from '../stadium/camera.js'
import { clearDeck, gridState, introState, stopWaiting } from '../stadium/intro.js'
import { stopRunning } from '../stadium/movement.js'
import { motion } from '../stadium/state.js'
import { reduce } from '../stadium/track.js'
import { publicSummary } from '../storage/book.js'
import { defaultNickname, remember, safeName } from '../storage/profile.js'
import { paintBets } from './board.js'
import { clearChat, lobbyControls } from './chat.js'
import { playerColors } from './common.js'
import { control, element } from './dom.js'
import { avatars, byId, modal, nick, play, spotList } from './elements.js'
import { rosterChip, rosterRecordButton } from './host.js'
import { boards, enterRaceLayout } from './layout.js'
import { revealGame } from './loading.js'
import { dismissPicker } from './picker.js'

// Seats stay compact in game state. A separate chair keeps the chosen
// lobby row and its chip color stable when there are gaps in the roster.
// Locks belong to physical chairs, independent of each player's display order.
function chairLocked(chair) {
  return session.room?.lockedChairs?.includes(chair) ?? false
}
function firstOpenChair() {
  for (let chair = 0; chair < 8; chair++) {
    if (!chairLocked(chair) && !session.room.seats.some((p) => p.chair === chair)) return chair
  }
  return -1
}
function hasVacancy() {
  return firstOpenChair() >= 0
}
function assignChairs() {
  const free = new Set([0, 1, 2, 3, 4, 5, 6, 7].filter((i) => !chairLocked(i)))
  for (const p of session.room.seats) if (!free.delete(p.chair)) delete p.chair
  for (const p of session.room.seats)
    if (p.chair == null) {
      p.chair = free.values().next().value
      free.delete(p.chair)
    }
}
function chairOf(i) {
  return session.room?.seats[i]?.chair ?? i
}
// Reorder only the local view. Keep seat indices, chip colors and the queue intact.
function displaySeats(includeEmpty = false) {
  const seats = Array.from({ length: 8 }, (_, chair) => ({ chair, index: -1 }))
  session.room?.seats.forEach((p, i) => {
    seats[chairOf(i)].index = i
  })
  const mine = mySeat()
  const top = mine >= 0 ? chairOf(mine) : includeEmpty && queueAt() >= 0 ? firstOpenChair() : -1
  if (top >= 0) seats.unshift(...seats.splice(top, 1))
  return includeEmpty ? seats : seats.filter((s) => s.index >= 0)
}
const chipColorsEn = ['Green', 'Blue', 'Red', 'Purple', 'Orange', 'Teal', 'Pink', 'Slate', 'Ochre']
const chipColors = ['초록', '파랑', '빨강', '보라', '주황', '청록', '자주', '먹색', '황토']
function botIcon() {
  return byId('botIcon').content.firstElementChild.cloneNode(true)
}
function botDisplayName(p) {
  if (!p.bot) return p.name
  const trainer = stadiumBots.find((b) => b.type === p.bot)
  return trainer ? 'BOT ' + ui(trainer.name) : p.name.replace(/^봇 /, 'BOT ')
}
function markBotName(node) {
  const label = element('span', 'BOT', 'bot-label')
  node.replaceChildren(botIcon(), node.textContent.replace(/^(?:봇|BOT) /, ''), label)
}
function seatChip(i) {
  return chairChip(i == null ? null : chairOf(i))
}
function chairChip(i) {
  const chip = element('span', undefined, i == null ? 'seat-chip blank' : 'seat-chip placed-chip')
  if (i == null) chip.setAttribute('aria-hidden', 'true')
  else {
    chip.style.setProperty('--player', playerColors[i])
    chip.setAttribute('role', 'img')
    chip.setAttribute('aria-label', locale.english ? chipColorsEn[i] + ' chip' : chipColors[i] + ' 칩')
  }
  return chip
}
function hostCrown() {
  const crown = element('span', undefined, 'host-crown')
  crown.setAttribute('role', 'img')
  crown.setAttribute('aria-label', ui('방장'))
  crown.innerHTML =
    '<svg aria-hidden="true" viewBox="0 0 26 19" stroke="#8a490c" stroke-width="1.3" stroke-linejoin="round"><path fill="#ffbb25" d="M4.5 14 2 4l6.5 4L13 2l4.5 6L24 4l-2.5 10Z"/><path stroke="none" fill="#ffed87" d="m3.5 5.8 5.2 3.5L13 3.5l4.3 5.8 5.2-3.5-1 3.2-4.6 2.3L13 6l-3.9 5.3L4.5 9Z"/><g fill="#ffe373"><circle cx="2.2" cy="4" r="1.5"/><circle cx="13" cy="2.3" r="1.6"/><circle cx="23.8" cy="4" r="1.5"/><rect x="4" y="13.6" width="18" height="3.6" rx="1.5"/></g><path fill="#ed5133" stroke-width=".8" d="m13 7 2.3 3-2.3 2.7-2.3-2.7Z"/></svg>'
  return crown
}
// A host may run a tournament without taking a playing seat.
function lobbyOwner() {
  return session.room?.owner
}
const guestTip = { guestTipDismissed: false }
let heardRoster = null
function renderHall() {
  const list = session.room?.seats ?? [],
    q = session.room?.queue ?? [],
    mine = myself(),
    host = isLeader()
  if (session.connected && !session.room.playing) {
    const roster = new Map(
      members()
        .filter((p) => p.online)
        .map((p) => [p.id, list.includes(p) ? (p.ready ? 'ready' : 'seat') : 'watch']),
    )
    if (heardRoster && cue?.name === 'lobby') {
      const changes = [...roster].filter(([id, state]) => heardRoster.get(id) !== state)
      if (
        changes.some(
          ([id, state]) => state !== 'watch' && (!heardRoster.has(id) || heardRoster.get(id) === 'watch'),
        )
      )
        playEffect('chip', 0.62)
      else if (changes.some(([, state]) => state === 'ready')) playEffect('ready', 0.46)
      else if (changes.some(([id]) => !heardRoster.has(id))) playEffect('enter', 0.48)
    }
    heardRoster = roster
  }
  byId('guestTip').hidden =
    guestTip.guestTipDismissed || !session.connected || mine?.name !== defaultNickname
  if (!nick.form.hidden) {
    nick.form.querySelector('button').disabled =
      !document.body.classList.contains('atHome') && (!session.connected || !mine)
    if (mine && !nick.value && document.activeElement !== nick) nick.value = mine.name
  }
  byId('seats').replaceChildren(
    ...displaySeats(true).map(({ chair, index: i }, row) => {
      const li = element('li'),
        p = list[i]
      if (!p) {
        const blank = seatChip(null),
          locked = chairLocked(chair)
        if (locked) {
          blank.classList.add('locked')
          blank.innerHTML =
            '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 11V8a5.5 5.5 0 0 1 11 0v3" fill="none" stroke="currentColor" stroke-width="2.5"/><rect x="3.5" y="10" width="17" height="12" rx="3" fill="currentColor"/><path d="M12 14v4" stroke="#fff5da" stroke-width="2.5" stroke-linecap="round"/></svg>'
        }
        const choosing =
          row === 0 && session.connected && queueAt() >= 0 && !locked && !session.room.playing
        if (choosing) {
          const joinButton = control(
            undefined,
            () => sendAction({ kind: 'choose-chair', chair, stats: publicSummary() }),
            'join-chair',
          )
          joinButton.setAttribute(
            'aria-label',
            locale.english ? 'Join ' + chipColorsEn[chair] + ' seat' : chipColors[chair] + ' 빈자리 참가',
          )
          joinButton.style.setProperty('--seat', playerColors[chair])
          blank.innerHTML =
            '<svg aria-hidden="true" viewBox="0 0 16 16"><path d="M1 8h14M8 1v14" stroke="currentColor" stroke-width="3.5"/></svg>'
          joinButton.append(blank)
          li.append(joinButton)
        }
        if (host) {
          const toggle = control(undefined, () => toggleChair(chair), 'seat-lock')
          toggle.setAttribute(
            'aria-label',
            locale.english ? 'Lock ' + chipColorsEn[chair] + ' seat' : chipColors[chair] + ' 자리 잠금',
          )
          toggle.setAttribute('aria-pressed', String(locked))
          toggle.title = locked ? ui('잠금 해제') : ui('자리 잠금')
          if (choosing) {
            // The first hole is still the spectator's join control.
            toggle.classList.add('beside-join')
            toggle.innerHTML =
              '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 10V7a5 5 0 0 1 10 0"/><rect x="4" y="10" width="16" height="12" rx="3"/><path d="M12 15v2"/></svg>'
          } else toggle.append(blank)
          const add = control(undefined, () => addRandomBot(chair), 'fill-bot')
          add.title = ui('랜덤 BOT 추가')
          add.setAttribute(
            'aria-label',
            locale.english
              ? 'Add a random bot to ' + chipColorsEn[chair] + ' seat'
              : chipColors[chair] + ' 자리에 랜덤 BOT 추가',
          )
          add.prepend(botIcon())
          add.disabled = locked
          li.append(toggle, add)
        } else if (!choosing) {
          li.append(blank)
          if (locked) li.append(element('b', ui('잠김'), 'empty'))
        }
        return li
      }
      li.classList.toggle('mine', p.id === session.me)
      const d = element('div'),
        lead = p.id === lobbyOwner()
      d.append(element('b', botDisplayName(p)))
      if (!lead || !p.online)
        d.append(
          element(
            'small',
            !p.online ? ui('재접속 중') : p.ready ? ui('✓ 준비 완료') : ui('준비 중'),
            !p.online ? '' : p.ready ? 'ok' : 'not-ready',
          ),
        )
      if (p.bot) {
        markBotName(d.firstElementChild)
        d.lastElementChild.textContent = ui(stadiumBots.find((b) => b.type === p.bot)?.style || '준비 완료')
        d.lastElementChild.className = 'bot-style'
      }
      li.append(rosterChip(p, i), d)
      if (host && p.bot) {
        const remove = control(undefined, () => removeBot(p.id), 'remove-bot')
        remove.innerHTML =
          '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="m6 6 12 12M6 18 18 6"/></svg>'
        remove.setAttribute(
          'aria-label',
          locale.english ? 'Remove ' + botDisplayName(p) : botDisplayName(p) + ' 빼기',
        )
        li.append(remove)
      } else if (canMovePlayer(p)) li.append(queueArrow(p))
      return li
    }),
  )
  byId('queueCount').textContent = q.length ? q.length + (locale.english ? '' : '명') : ''
  const queueList = byId('queueList')
  queueList.replaceChildren(
    ...q.map((p) => {
      const row = element('li'),
        name = element('b', p.name)
      name.title = p.name
      row.classList.toggle('mine', p.id === session.me)
      row.append(rosterRecordButton(p, name, 'record-name'))
      if (p.id === session.me) row.append(element('span', ui('나'), 'self-badge'))
      if (p.id === lobbyOwner()) row.append(hostCrown())
      return row
    }),
  )
  renderHallAction()
}
function canLaunch() {
  return (
    isLeader() &&
    !session.room.playing &&
    !handoffState.hostRequest &&
    session.room.seats.length >= 2 &&
    session.room.seats.every((p) => p.online && (p.id === session.room.owner || p.ready))
  )
}
function renderHallAction() {
  byId('copyInvite').disabled = !session.connected
  if (document.body.classList.contains('atHome')) {
    play.hidden = false
    play.disabled = document.body.classList.contains('creating')
    play.firstElementChild.textContent = play.disabled ? '…' : 'CREATE'
    byId('hallHelp').textContent = ui('친구를 초대할 방 만들기')
    return
  }
  const mine = myself(),
    host = !!session.room && lobbyOwner() === session.me
  const visible = host || mySeat() >= 0
  play.hidden = !visible
  play.disabled = !visible || !session.connected || !mine || session.room.playing || (host && !canLaunch())
  const wasReady = play.getAttribute('aria-pressed') === 'true'
  if (host || !visible) play.removeAttribute('aria-pressed')
  else play.setAttribute('aria-pressed', String(!!mine?.ready))
  const label = !visible ? '' : host ? 'START' : 'READY'
  const word = play.firstElementChild
  if (word.textContent !== label) word.textContent = label
  if (wasReady && !host && !play.disabled && !mine.ready && !reduce.matches) {
    word.animate(
      [
        { transform: 'var(--floor)', translate: '0 6%', scale: 'var(--stamp-scale,1.18)' },
        { transform: 'var(--front)', translate: '0 -7%', scale: '1.16' },
      ],
      { duration: 240, easing: 'ease-out' },
    )
  }
  byId('hallHelp').textContent = !session.connected
    ? connection.netMessage
    : !visible
      ? ''
      : host
        ? session.room.seats.length < 2
          ? ui('BOT을 추가하거나 친구가 들어오면 시작할 수 있어.')
          : play.disabled
            ? ui('참가자 전원이 연결되고 준비해야 시작할 수 있어.')
            : ui('모두 준비됐어! 첫 경주를 시작해 봐.')
        : mine.ready
          ? ui('준비 완료. READY를 다시 누르면 취소돼.')
          : ui('준비가 되면 READY를 눌러 줘.')
}
const nameNotice = byId('nameNotice')
function canEditSeats() {
  return isLeader() && !session.room.playing && !handoffState.hostRequest
}
function toggleChair(chair) {
  if (!canEditSeats() || session.room.seats.some((p) => p.chair === chair)) return
  if (chairLocked(chair)) {
    session.room.lockedChairs = session.room.lockedChairs.filter((c) => c !== chair)
  } else (session.room.lockedChairs ??= []).push(chair)
  broadcast()
}
function addRandomBot(chair) {
  if (
    !canEditSeats() ||
    chairLocked(chair) ||
    !hasVacancy() ||
    session.room.seats.some((p) => p.chair === chair)
  )
    return
  const pool = stadiumBots.filter((b) => !session.room.seats.some((p) => p.bot === b.type))
  const bot = pool[Math.floor(Math.random() * pool.length)]
  if (!bot) return
  const avatar = avatars.findIndex((_, i) => !session.room.seats.some((p) => p.avatar === i))
  session.room.seats.push({
    id: 'bot-' + bot.type,
    bot: bot.type,
    name: 'BOT ' + bot.name,
    avatar,
    chair,
    ready: true,
    online: true,
  })
  broadcast()
}
function removeBot(id) {
  if (!canEditSeats()) return
  const i = session.room.seats.findIndex((p) => p.id === id && p.bot)
  if (i < 0) return
  session.room.seats.splice(i, 1)
  broadcast()
}
function hallThump(delay) {
  const ctx = bellContext
  if (!audioEnabled.effects || ctx?.state !== 'running' || document.hidden) return
  const t = ctx.currentTime + delay,
    tone = ctx.createOscillator(),
    gain = ctx.createGain()
  tone.frequency.setValueAtTime(185, t)
  tone.frequency.exponentialRampToValueAtTime(56, t + 0.105)
  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(0.32, t + 0.006)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18)
  tone.connect(gain).connect(ctx.destination)
  effects.add(tone)
  tone.onended = () => effects.delete(tone)
  tone.start(t)
  tone.stop(t + 0.19)
}
let hallLanding = null
function dropHallWord() {
  const word = play.firstElementChild,
    style = getComputedStyle(word)
  // Freeze the hover scale through the entire drop and the ready state.
  const scale = style.scale
  word.style.setProperty('--stamp-scale', scale)
  if (reduce.matches) {
    hallThump(0)
    return null
  }
  const duration = 600,
    impact = 310
  // Rotate and descend together from the current hover position until contact.
  // Once stamped, the word follows the tray's recoil.
  const front = { transform: 'var(--front)', color: style.color, textShadow: style.textShadow }
  const stamp = {
    transform: 'var(--floor)',
    scale,
    translate: '0 6%',
    color: isLeader() ? style.color : style.getPropertyValue('--ready-ink'),
    textShadow: 'none',
  }
  const fall = word.animate(
    [
      { ...front, translate: style.translate, scale, easing: 'cubic-bezier(.32,.16,.68,.5)' },
      { ...stamp, offset: impact / duration },
      { ...stamp, translate: '0 14%', offset: (impact + 55) / duration },
      { ...stamp, translate: '0 3%', offset: (impact + 110) / duration },
      { ...stamp, offset: (impact + 165) / duration },
      stamp,
    ],
    { duration },
  )
  trayMotion.animate(
    [{ translate: '0 0' }, { translate: '0 2.2%' }, { translate: '0 -.8%' }, { translate: '0 0' }],
    { delay: impact, duration: 165 },
  )
  hallThump(impact / 1000)
  return fall
}
function onlineHint() {
  // Spectators can scroll the board. availableTokens() keeps every bet disabled.
  spotList.inert = !session.connected
}
function releaseLobby() {
  session.room.playing = false
  session.room.game = null
  session.room.gameId = ''
  session.room.seats = session.room.seats.filter((p) => p.online)
  session.room.queue = session.room.queue.filter((p) => p.online)
  session.room.seats.forEach((p) => (p.ready = !!p.bot))
  showLobby()
  broadcast()
}
function haltView() {
  stopRaceAudio()
  clearEffects()
  clearIntermission()
  clearTimeout(throwState.throwTimer)
  clearTimeout(raceState.autoTimer)
  clearTimeout(motion.finishTimer)
  stopRunning()
  stopWaiting()
  cancelAnimationFrame(introState.introFrame)
  introState.introActive = false
  gridState.lift = null
  clearDeck()
  cancelAnimationFrame(photoFrame)
  dismissPicker()
  modal.close()
  raceState.automatic = false
  raceClock.deadline = 0
}
function showLobby() {
  if (!document.body.classList.contains('inHall')) {
    clearChat()
    haltView()
    boards.classList.remove('switching')
    document.body.classList.add('inHall')
    lobbyControls()
    session.applying = true
    gameState.match = new BettingMatch(1)
    startRound()
    session.applying = false
    connection.shownGame = ''
    session.lastPhase = ''
    frameTrack()
  }
  if (cue?.name !== 'lobby') heardRoster = null
  cueRaceAudio('lobby')
  renderHall()
  revealGame()
}
// The host may move a human player. Other peers may only move themselves.
function canMovePlayer(p) {
  return (
    session.connected &&
    !session.room.playing &&
    !handoffState.hostRequest &&
    p.online &&
    !p.bot &&
    (isLeader() || p.id === session.me)
  )
}
function queueArrow(p) {
  const button = control(undefined, () => sendAction({ kind: 'wait', target: p.id }), 'queue-arrow')
  button.title =
    (p.id === session.me ? ui('나') : p.name) + (locale.english ? ' · Spectate' : ' · 관전으로 이동')
  button.setAttribute('aria-label', button.title)
  button.innerHTML =
    '<svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>'
  return button
}
function moveToQueue(actor, id) {
  if (session.room.playing || handoffState.hostRequest || (actor !== id && actor !== session.me)) return
  const i = session.room.seats.findIndex((v) => v.id === id)
  if (i < 0 || !canMovePlayer(session.room.seats[i])) return
  const [p] = session.room.seats.splice(i, 1)
  delete p.chair
  p.ready = false
  session.room.queue.push(p)
  broadcast()
}
// Resolve each explicit join against the latest seats, including simultaneous taps.
function chooseChair(player) {
  const index = session.room.queue.indexOf(player)
  if (index < 0 || !isLeader() || session.room.playing) return
  const chair = firstOpenChair()
  if (chair < 0) return
  session.room.queue.splice(index, 1)
  player.chair = chair
  player.ready = false
  session.room.seats.push(player)
  broadcast()
}
function initLobby() {
  nick.oninput = () => {
    nameNotice.textContent = ''
  }
  nick.form.onsubmit = (e) => {
    e.preventDefault()
    if (!transport.identity) return
    if (
      !document.body.classList.contains('atHome') &&
      (!session.connected || !myself() || session.room.playing)
    )
      return
    const name = safeName(nick.value)
    nameNotice.classList.toggle('error', !name)
    if (!name) {
      nameNotice.textContent = ui('닉네임을 입력해 줘.')
      nick.focus()
      return
    }
    nick.value = name
    nick.blur()
    transport.identity.name = name
    transport.identity.customName = true
    remember()
    if (name !== defaultNickname) guestTip.guestTipDismissed = false
    sendAction({ kind: 'name', name })
    nameNotice.textContent = ui('닉네임을 저장했어.')
  }
  play.onclick = async () => {
    if (
      hallLanding ||
      play.disabled ||
      play.hidden ||
      !session.connected ||
      !myself() ||
      session.room.playing
    )
      return
    armBell()
    const host = isLeader()
    if (host ? !canLaunch() : mySeat() < 0) return
    if (!host && myself().ready) {
      sendAction({ kind: 'ready', ready: false })
      return
    }
    const lobby = session.room
    hallLanding = dropHallWord()
    if (!host) sendAction({ kind: 'ready', ready: true })
    if (hallLanding) {
      try {
        await hallLanding.finished
      } catch {
        return
      } finally {
        hallLanding = null
      }
    }
    // A seat, readiness or the host may change during the landing.
    if (!host || session.room !== lobby || !canLaunch() || !document.body.classList.contains('inHall'))
      return
    session.room.playing = true
    session.room.gameId = randomId()
    session.room.game = null
    gameState.match = new BettingMatch(session.room.seats.length)
    session.room.seats.forEach((p, i) => {
      if (p.bot) gameState.match.players[i].bot = stadiumBots.find((b) => b.type === p.bot)
    })
    enterRaceLayout()
    session.applying = true
    startRound()
    gameState.viewer = Math.max(0, mySeat())
    session.applying = false
    paintBets()
    setAuto(true)
  }
}

export {
  assignChairs,
  botDisplayName,
  chairChip,
  chairOf,
  chooseChair,
  displaySeats,
  guestTip,
  haltView,
  hostCrown,
  initLobby,
  lobbyOwner,
  markBotName,
  moveToQueue,
  nameNotice,
  onlineHint,
  releaseLobby,
  renderHall,
  renderHallAction,
  seatChip,
  showLobby,
}
