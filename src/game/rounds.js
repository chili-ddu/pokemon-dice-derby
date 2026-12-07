import { botDraft } from './bots.js'
import { setAuto, startRound } from './race.js'
import { saveGame } from './snapshot.js'
import { gameState } from './state.js'
import { publishGame } from '../network/mirror.js'
import { isLeader, mySeat, session } from '../network/session.js'
import { paintBets } from '../ui/board.js'
import { modal } from '../ui/elements.js'
import { releaseLobby } from '../ui/lobby.js'
import { onlineDraft } from '../ui/trainers.js'

// 포켓몬 프로필 출처 · PMDCollab / SpriteCollab
// https://github.com/PMDCollab/SpriteCollab/tree/master/portrait
// CHUNSOFT, 0palite, baronessfaron, Deltex12, Emmuffin, JemDragons, JFain, LT, Top_Kec, G〜
// CC BY-NC 4.0 https://creativecommons.org/licenses/by-nc/4.0/
// The host owns phase deadlines, including when a reconnect rebuilds the dialog.
const COUNT_MS = 4000,
  RESULT_MS = 10000,
  CHOICE_MS = 20000,
  FINAL_MS = 20000
const intermission = { phaseTimer: 0, draftTicker: 0 }
function clearIntermission() {
  clearTimeout(intermission.phaseTimer)
  clearInterval(intermission.draftTicker)
  intermission.phaseTimer = intermission.draftTicker = 0
}
function ownsClock() {
  return isLeader() && !session.room.handoff
}
function schedulePhase() {
  clearTimeout(intermission.phaseTimer)
  if (!ownsClock() || !gameState.match.stageUntil) return
  const table = gameState.match,
    phase = table.phase,
    round = table.round
  if (!['settled', 'draft'].includes(phase)) return
  intermission.phaseTimer = setTimeout(
    () => {
      if (
        gameState.match !== table ||
        gameState.match.round !== round ||
        gameState.match.phase !== phase ||
        !ownsClock()
      )
        return
      if (Date.now() < table.stageUntil) {
        schedulePhase()
        return
      }
      if (phase === 'settled' && round === 4) {
        releaseLobby()
      } else if (phase === 'settled') openOffers()
      else finalizeVip()
    },
    Math.max(0, table.stageUntil - Date.now()),
  )
}
function startScoreClock() {
  if (!gameState.match.stageUntil && ownsClock()) {
    gameState.match.stageUntil = Date.now() + (gameState.match.round === 4 ? FINAL_MS : RESULT_MS)
    saveGame()
  }
  schedulePhase()
}
function scoreCountEnd() {
  const duration = gameState.match.round === 4 ? FINAL_MS : RESULT_MS
  return (gameState.match.stageUntil ? gameState.match.stageUntil - duration : Date.now()) + COUNT_MS
}
function openOffers() {
  if (
    !ownsClock() ||
    gameState.match.phase !== 'settled' ||
    gameState.match.round === 4 ||
    !gameState.match.deal()
  )
    return
  gameState.match.stageUntil = Date.now() + CHOICE_MS
  botDraft()
  publishGame()
  onlineDraft()
}
// The same deadline applies even when every player has already made a selection.
function finalizeVip() {
  if (
    !ownsClock() ||
    gameState.match.phase !== 'draft' ||
    !gameState.match.stageUntil ||
    Date.now() < gameState.match.stageUntil
  )
    return
  const random = new Uint32Array(gameState.match.deals.length)
  crypto.getRandomValues(random)
  gameState.match.deals.forEach((offer, i) => {
    if (!offer?.length) return
    const pick = gameState.match.pendingVip?.[i],
      chosen = offer.includes(pick)
    const card = chosen ? pick : offer[Math.floor((random[i] / 4294967296) * offer.length)]
    gameState.match.awardVip(i, card)
  })
  startFollowingRace()
}
function startFollowingRace() {
  if (!ownsClock() || gameState.match.phase !== 'draft' || gameState.match.deals.some(Boolean)) return
  clearIntermission()
  gameState.match.stageUntil = 0
  gameState.match.prepare()
  modal.close()
  session.applying = true
  startRound()
  gameState.viewer = Math.max(0, mySeat())
  session.applying = false
  paintBets()
  if (gameState.match.canStart()) setAuto(true)
  else saveGame()
}

export {
  CHOICE_MS,
  COUNT_MS,
  FINAL_MS,
  RESULT_MS,
  clearIntermission,
  finalizeVip,
  intermission,
  ownsClock,
  schedulePhase,
  scoreCountEnd,
  startScoreClock,
}
