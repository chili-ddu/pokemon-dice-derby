import '../vendor/peer.js'
import { gamePath } from '../storage/keys.ts'
import { armBell, decodeClip } from '../audio/sound.js'
import { entrants } from '../data/entrants.js'
import { BettingMatch } from '../game/betting.js'
import { startRound } from '../game/race.js'
import { finalizeVip } from '../game/rounds.js'
import { raceSnapshot } from '../game/snapshot.js'
import { gameState } from '../game/state.js'
import { locale, ui } from '../locales/language.js'
import { handleAction } from './actions.js'
import { cancelHostRequest, checkTransfer, finishTransfer, handoffState, transferPause } from './handoff.js'
import { adoptGame, mirrorGame, publishGame } from './mirror.js'
import { applyPatch, resetPatches } from './patch.ts'
import { connection, isLeader, members, mySeat, myself, queueAt, session } from './session.js'
import { broadcast, congested, maxPeople, multicast, post, sendFullState } from './sync.js'
import { digest, grace, randomId, transport } from './transport.js'
import { publicSummary, readBook } from '../storage/book.js'
import { resumeLifetime } from '../storage/limits.js'
import { checkpoint, defaultNickname, readCheckpoint, safeName, setIdentity } from '../storage/profile.js'
import { recordState } from '../storage/records.js'
import { persistChat, restoreChatHistory, showChat } from '../ui/chat.js'
import { avatars, byId, modal, spotList } from '../ui/elements.js'
import { boards } from '../ui/layout.js'
import { bootRetry, bootScreen, bootTimeout } from '../ui/boot.ts'
import { haltView, renderHall, showLobby } from '../ui/lobby.js'
import { dismissPicker } from '../ui/picker.js'
import { cacheSummary, peerSummaries, receiveStats } from '../ui/records.js'

// The first peer to register the shared address is the sole race clock.
// Each client keeps the latest confirmed checkpoint for ordered handover.
let cacheTime = 0,
  successionTimer = 0
function addMember(id, name) {
  let p = members().find((p) => p.id === id)
  if (!p) {
    const named = entrants.findIndex((e) => name.startsWith(e[2][0][2]))
    p = { id, name, ready: false, avatar: named >= 0 ? named : parseInt(id.slice(0, 6), 16) % 9 }
    const used = members().map((m) => m.avatar)
    if (named < 0 && used.includes(p.avatar)) p.avatar = avatars.findIndex((_, i) => !used.includes(i))
    if (p.avatar < 0) p.avatar = 0
    session.room.queue.push(p)
  }
  if (!session.room.playing) p.name = name
  p.online = true
  delete p.gone
  return p
}
function dropMember(id) {
  const p = members().find((x) => x.id === id)
  if (!p) return
  p.online = false
  p.gone = Date.now()
  p.ready = false
}
function accept(c) {
  let id = null,
    joining = false
  const expire = setTimeout(() => {
    if (!id) c.close()
  }, 12000)
  c.on('data', async (raw) => {
    if (!isLeader() || typeof raw !== 'string' || raw.length > 1200) return
    let d
    try {
      d = JSON.parse(raw)
    } catch {
      return
    }
    if (!id) {
      if (
        joining ||
        d?.kind !== 'hello' ||
        typeof d.ticket !== 'string' ||
        !/^[a-f0-9]{32}$/.test(d.ticket)
      )
        return
      joining = true
      const key = await digest(d.ticket)
      if (!isLeader() || !c.open || key === session.me) {
        c.close()
        return
      }
      // Keep disconnected seats reserved for their owners, including a reload.
      const people = members().filter((p) => !p.bot)
      if (people.length >= maxPeople && !people.some((p) => p.id === key)) {
        post(c, { kind: 'full' })
        setTimeout(() => c.close(), 500)
        return
      }
      c.usePatches = d.patches === 1
      c.needsState = true
      id = key
      clearTimeout(expire)
      const prior = transport.links.get(id)
      transport.links.set(id, c)
      prior?.close()
      c.heard = Date.now()
      addMember(id, safeName(d.name) || defaultNickname)
      if (session.room.seats.some((p) => p.id === id)) cacheSummary(id, d.stats)
      if (session.room.handoff) checkTransfer()
      else if (session.room.playing) publishGame()
      else broadcast()
      return
    }
    if (transport.links.get(id) !== c) return
    c.heard = Date.now()
    if (d?.kind === 'resync') {
      c.needsState = true
      return
    }
    if (d?.kind !== 'pong') handleAction(id, d)
  })
  function gone() {
    clearTimeout(expire)
    if (!isLeader() || !id || transport.links.get(id) !== c) return
    if (handoffState.hostRequest?.id === id) cancelHostRequest()
    peerSummaries.delete(c)
    transport.links.delete(id)
    dropMember(id)
    broadcast()
  }
  c.on('close', gone)
  c.on('error', gone)
}
function service() {
  if (connection.leaving) return
  const now = Date.now()
  if (isLeader()) {
    for (const [id, c] of transport.links) {
      if (now - c.heard > 8500) {
        peerSummaries.delete(c)
        transport.links.delete(id)
        dropMember(id)
        c.close()
        broadcast()
      } else if (c.needsState && !congested(c)) sendFullState(c)
      else post(c, { kind: 'ping' })
    }
    let changed = false
    for (const p of members()) {
      // A seated player keeps the same identity and bets through all four races.
      if (p.online || now - p.gone < grace) continue
      if (session.room.queue.includes(p)) session.room.queue.splice(session.room.queue.indexOf(p), 1)
      else if (!session.room.playing) session.room.seats.splice(session.room.seats.indexOf(p), 1)
      else continue
      changed = true
    }
    if (
      !session.room.handoff &&
      session.room.playing &&
      gameState.match.phase === 'draft' &&
      gameState.match.stageUntil &&
      now >= gameState.match.stageUntil
    )
      finalizeVip()
    if (changed) broadcast()
  } else if (session.connected && now - transport.lastBeat > grace) lost(transport.lastBeat)
}
function cleanupPeer() {
  clearTimeout(transport.watchdog)
  clearTimeout(transport.rejoinTimer)
  for (const c of transport.links.values()) peerSummaries.delete(c)
  resetPatches()
  const old = transport.peer
  transport.peer = null
  transport.link = null
  transport.links.clear()
  session.hosting = false
  session.connected = false
  if (old && !old.destroyed) old.destroy()
}
function statusMessage(text) {
  connection.netMessage = text
  if (bootScreen.isConnected) byId('bootStatus').textContent = text
  if (document.body.classList.contains('inHall')) renderHall()
  else spotList.inert = true
}
// A page reload and a closed tab look identical to the other peers. Rejoin
// immediately, but reserve the public room address for its owner for five seconds.
function cancelSuccession() {
  clearTimeout(successionTimer)
  successionTimer = 0
}
function waitForOwner(since) {
  cancelSuccession()
  const order = session.room.seats.filter((p) => !p.bot && p.online && p.id !== session.room.owner)
  const seat = order.findIndex((p) => p.id === session.me)
  const rank = seat >= 0 ? seat : order.length + Math.max(0, queueAt())
  const remaining = Math.max(0, since + grace + rank * 900 - Date.now())
  successionTimer = setTimeout(() => {
    successionTimer = 0
    if (!session.connected && !connection.leaving && !session.room?.handoff) claim()
  }, remaining)
  if (remaining > 0) transport.rejoinTimer = setTimeout(join, Math.min(500, remaining))
}
function lost(since = Date.now()) {
  if (connection.leaving || !session.connected) return
  cancelHostRequest()
  clearTimeout(handoffState.swapTimer)
  if (session.room?.handoff) {
    const original = session.hosting,
      chosen = session.room.handoff.to === session.me
    session.connected = session.hosting = false
    cacheTime = transport.lossAt = Date.now()
    checkpoint()
    transferPause()
    const restart = () => {
      cleanupPeer()
      transport.rejoinTimer = setTimeout(() => (chosen ? claim() : join()), chosen ? 430 : 1050)
    }
    if (original) transport.rejoinTimer = setTimeout(restart, 180)
    else restart()
    return
  }
  if (session.room?.playing) {
    if (isLeader()) session.room.game = raceSnapshot()
    haltView()
    connection.shownGame = ''
    spotList.inert = true
  }
  cleanupPeer()
  transport.lossAt = since
  cacheTime = Date.now()
  checkpoint()
  statusMessage(ui('방장 연결 확인 중…'))
  if (session.room.owner === session.me) claim()
  else waitForOwner(transport.lossAt)
}
function retry(text, delay = 1600) {
  if (connection.leaving) return
  cleanupPeer()
  statusMessage(text)
  // A failed early join must never turn into a premature election.
  if (successionTimer) {
    transport.rejoinTimer = setTimeout(join, 450 + Math.random() * 200)
    return
  }
  const standby =
    session.room?.handoff && session.room.handoff.to !== session.me && Date.now() - cacheTime < 5000
  transport.rejoinTimer = setTimeout(() => (standby ? join() : claim()), delay + Math.random() * 450)
}
function makePeer(id) {
  const p = new window.Peer(id, { secure: true, debug: 0 })
  transport.peer = p
  p.on('disconnected', () => {
    if (transport.peer !== p || connection.leaving) return
    if (session.connected) {
      try {
        p.reconnect()
      } catch {}
      clearTimeout(transport.watchdog)
      transport.watchdog = setTimeout(() => {
        if (transport.peer === p && p.disconnected) lost()
      }, 4500)
    }
  })
  p.on('close', () => {
    if (transport.peer === p && !connection.leaving && session.connected) lost()
  })
  return p
}
function claim() {
  if (connection.leaving) return
  cleanupPeer()
  transport.attempt++
  statusMessage(transport.attempt > 1 ? ui('공용 경기장에 다시 연결 중…') : ui('경기장에 연결 중…'))
  const p = makePeer(transport.alias)
  transport.watchdog = setTimeout(() => {
    if (transport.peer === p && !session.connected) retry(ui('연결이 지연되고 있어. 다시 시도할게.'))
  }, 9500)
  p.on('error', (e) => {
    if (transport.peer !== p || connection.leaving) return
    if (e.type === 'unavailable-id') {
      // PeerJS may still be releasing our old registration after a reload.
      if (
        session.room?.owner === session.me &&
        !session.room.handoff &&
        Date.now() - cacheTime < grace - 600
      ) {
        retry(ui('경기장에 다시 입장 중…'), 180)
        return
      }
      if (session.room?.handoff?.to === session.me && Date.now() - cacheTime < 2800) {
        retry(ui('방장 연결을 넘겨받는 중…'), 300)
        return
      }
      cleanupPeer()
      join()
      return
    }
    if (!session.connected) retry(ui('경기장 연결을 다시 시도하고 있어.'))
    else if (p.destroyed) lost()
  })
  p.on('connection', accept)
  p.on('open', () => {
    if (transport.peer !== p || connection.leaving || session.connected) return
    clearTimeout(transport.watchdog)
    transport.attempt = 0
    session.hosting = session.connected = true
    // Surviving peers need the roster through the five-second election itself.
    // The departed host is removed below. Cold starts already passed readCheckpoint.
    const carry =
      session.room &&
      members().some((p) => p.id === session.me) &&
      Date.now() - cacheTime < (session.room.playing ? resumeLifetime : 60000)
    if (!carry)
      session.room = {
        owner: session.me,
        seats: [],
        queue: [],
        lockedChairs: [],
        playing: false,
        game: null,
        gameId: '',
        revision: 0,
      }
    const former = session.room.owner
    session.room.owner = session.me
    for (const p of members())
      if (!p.bot && p.id !== session.me && p.online) {
        p.online = false
        p.gone = Date.now()
        if (p.id === former) p.ready = false
      }
    addMember(session.me, transport.identity.name)
    // Becoming host never changes a waiting player's seat choice.
    if (former !== session.me && !session.room.playing && !session.room.handoff) {
      session.room.seats = session.room.seats.filter((p) => p.id !== former)
      session.room.queue = session.room.queue.filter((p) => p.id !== former)
    }
    cancelSuccession()
    transport.lossAt = 0
    if (session.room.handoff) {
      transferPause()
      handoffState.swapTimer = setTimeout(finishTransfer, 5000)
      checkTransfer()
      return
    }
    boards.inert = false
    if (session.room.playing && session.room.game) {
      adoptGame(session.room.game, true)
      publishGame()
    } else {
      showLobby()
      broadcast()
    }
  })
}
function join() {
  if (connection.leaving) return
  const p = makePeer('runner-' + randomId())
  transport.watchdog = setTimeout(() => {
    if (transport.peer === p && !session.connected) retry(ui('방장에게 다시 연결 중…'), 700)
  }, 8500)
  p.on('error', (e) => {
    if (transport.peer !== p || connection.leaving) return
    if (!session.connected) retry(ui('경기장에 다시 입장 중…'), 800)
    else if (p.destroyed) lost()
  })
  p.on('open', () => {
    if (transport.peer !== p || session.connected || transport.link) return
    const c = (transport.link = p.connect(transport.alias, { reliable: true }))
    c.on('open', () =>
      post(c, {
        kind: 'hello',
        patches: 1,
        ticket: transport.identity.ticket,
        name: transport.identity.name,
        stats: mySeat() >= 0 ? publicSummary() : undefined,
      }),
    )
    c.on('data', (raw) => {
      if (transport.peer !== p || transport.link !== c || connection.leaving || typeof raw !== 'string')
        return
      let d
      try {
        d = JSON.parse(raw)
      } catch {
        return
      }
      transport.lastBeat = Date.now()
      if (d.kind === 'full') {
        cancelSuccession()
        cleanupPeer()
        clearTimeout(bootTimeout)
        if (!bootScreen.isConnected) document.body.prepend(bootScreen)
        document.body.classList.add('booting')
        document.querySelector('main').inert = true
        bootScreen.querySelector('strong').lang = locale.english ? 'en' : 'ko'
        bootScreen.querySelector('strong').textContent = locale.english ? 'FULL' : '정원 마감'
        byId('bootStatus').textContent = locale.english
          ? 'All 24 spots are taken. Try again later.'
          : '접속 인원 24명이 다 찼어. 잠시 후 다시 시도해 줘.'
        bootRetry.hidden = false
        return
      }
      if (d.kind === 'patch') {
        const next = applyPatch(session.room, d)
        if (!next) {
          if (!c.awaitingState) post(c, { kind: 'resync' })
          c.awaitingState = true
          return
        }
        d = { kind: 'state', room: next, sentAt: d.sentAt }
      }
      if (d.kind === 'ping') {
        post(c, { kind: 'pong' })
        return
      }
      if (d.kind === 'chat') {
        showChat(d)
        return
      }
      if (d.kind === 'stats-request' || d.kind === 'stats-reply') {
        receiveStats(d)
        return
      }
      if (d.kind === 'host-probe' && session.connected && !session.room.playing && myself()) {
        post(c, { kind: 'host-ready', nonce: d.nonce })
        return
      }
      if (d.kind === 'transfer' || d.kind === 'host-away') {
        if (d.room) {
          session.room = d.room
          if (session.room.game?.table.stageUntil && d.sentAt)
            session.room.game.table.stageUntil += Date.now() - d.sentAt
        }
        lost()
        return
      }
      if (d.kind !== 'state' || !d.room?.seats || !d.room?.queue || d.room.seats.length > 8) return
      c.awaitingState = false
      const hadSeat = mySeat() >= 0
      session.room = d.room
      // Use the time remaining at the host, even if devices have different wall clocks.
      if (session.room.game?.table.stageUntil && d.sentAt)
        session.room.game.table.stageUntil += Date.now() - d.sentAt
      if (!myself()) return
      cancelSuccession()
      session.connected = true
      transport.lossAt = 0
      transport.attempt = 0
      clearTimeout(transport.watchdog)
      checkpoint()
      if (session.room.handoff) {
        transferPause()
        return
      }
      boards.inert = false
      if (hadSeat && queueAt() >= 0) {
        dismissPicker()
        modal.close()
      }
      if (session.room.playing && session.room.game) mirrorGame()
      else showLobby()
    })
    function down() {
      if (transport.peer === p && !connection.leaving) {
        if (session.connected) lost()
        else retry(ui('경기장에 다시 연결 중…'), 600)
      }
    }
    c.on('close', down)
    c.on('error', down)
  })
}
function disconnectPage() {
  if (connection.leaving) return
  connection.leaving = true
  cancelSuccession()
  cancelHostRequest()
  clearTimeout(handoffState.swapTimer)
  if (isLeader()) {
    if (session.room.playing && !session.room.handoff) session.room.game = raceSnapshot()
    // Only a confirmed manual handoff should bypass the reconnect window.
    multicast({
      kind: session.room.handoff ? 'transfer' : 'host-away',
      room: session.room,
      sentAt: Date.now(),
    })
  }
  if (session.connected) checkpoint()
  if (session.room?.playing) haltView()
  cleanupPeer()
}
async function openStadium() {
  gameState.match = new BettingMatch(1)
  startRound()
  renderHall()
  try {
    if (!window.Peer || !window.RTCPeerConnection || !crypto.subtle) throw Error('unsupported')
    await setIdentity()
    restoreChatHistory()
    try {
      readBook()
    } catch {
      recordState.recordError = true
    }
    // A different deployment receives its own single address, with no room codes.
    const namespace =
      location.origin +
      gamePath.replace(/(?:index|pokemon-dice-derby|pokemon-dice-race|pokemon-oval-live)\.html$/, '')
    transport.alias = 'pokerun-v1-' + (await digest(namespace)).slice(0, 30)
    const recent = readCheckpoint()
    // Decode during the peer handshake. Only showLobby() requests lobby playback.
    armBell(false)
    if (!recent?.room?.playing) decodeClip('lobby')
    if (recent) {
      session.room = recent.room
      cacheTime = recent.at
      const others = members().some((p) => !p.bot && p.id !== session.me && p.online)
      if (session.room.handoff) {
        if (session.room.handoff.to === session.me) claim()
        else join()
      } else if (session.room.owner !== session.me) {
        waitForOwner(Date.now())
      } else if (others && Date.now() - cacheTime >= grace) {
        // A successor may already be in charge. Join it before trying to host.
        join()
      } else claim()
    } else claim()
    setInterval(service, 1000)
    setInterval(() => {
      if (connection.leaving) return
      persistChat()
      if (session.connected) checkpoint()
      else readCheckpoint()
    }, 30000)
    window.addEventListener('pagehide', disconnectPage)
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) location.reload()
    })
    document.addEventListener('visibilitychange', () => {
      persistChat()
      if (document.hidden && session.connected) checkpoint()
      if (!document.hidden && session.connected && !isLeader() && Date.now() - transport.lastBeat > grace)
        lost(transport.lastBeat)
    })
  } catch {
    statusMessage(ui('온라인 경기는 HTTPS와 WebRTC가 필요해.'))
    bootScreen.querySelector('strong').lang = locale.english ? 'en' : 'ko'
    bootScreen.querySelector('strong').textContent = ui('연결 실패')
    bootRetry.hidden = false
  }
}

export { lost, openStadium, statusMessage }
