import { gameState } from '../game/state.js'
import { sendAction } from '../network/actions.js'
import { isLeader, mySeat, session } from '../network/session.js'
import { appendResult, publicSummary, recordsPrefix } from './book.js'

const recordState = { lastRecordKey: '', recordError: false }
function saveResult() {
  if (
    gameState.match.phase !== 'settled' ||
    gameState.match.round !== 4 ||
    !session.room?.gameId ||
    !gameState.match.roundLog?.[3]
  )
    return
  const seat = mySeat()
  if (!session.room.playing || seat < 0 || !session.connected) return
  const key = recordsPrefix() + session.room.gameId
  if (key === recordState.lastRecordKey) return
  try {
    const final = gameState.match.players[seat].money,
      values = gameState.match.players.map((p) => p.money)
    const rank = 1 + values.filter((v) => v > final).length
    const rounds = gameState.match.roundLog
      .map((r, i) => r && { ...r.results[seat], n: i + 1, art: r.art, name: r.name })
      .filter(Boolean)
    const item = {
      at: gameState.match.roundLog[3].at,
      rank,
      tied: values.filter((v) => v === final).length > 1,
      count: values.length,
      total: final,
      rounds,
    }
    appendResult(key, item)
    recordState.lastRecordKey = key
    recordState.recordError = false
    if (!isLeader()) sendAction({ kind: 'stats-update', stats: publicSummary() })
  } catch {
    recordState.recordError = true
  }
}

export { recordState, saveResult }
