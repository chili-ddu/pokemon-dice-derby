import { gameState } from './state.js'
import { RESULT_MS, CHOICE_MS, FINAL_MS } from './rules.ts'

// 포켓몬 프로필 출처 · PMDCollab / SpriteCollab
// https://github.com/PMDCollab/SpriteCollab/tree/master/portrait
// CHUNSOFT, 0palite, baronessfaron, Deltex12, Emmuffin, JemDragons, JFain, LT, Top_Kec, G〜
// CC BY-NC 4.0 https://creativecommons.org/licenses/by-nc/4.0/
const COUNT_MS = 4000
const intermission = { draftTicker: 0 }
function clearIntermission() {
  clearInterval(intermission.draftTicker)
  intermission.draftTicker = 0
}
function scoreCountEnd() {
  const duration = gameState.match.round === 4 ? FINAL_MS : RESULT_MS
  return (gameState.match.stageUntil ? gameState.match.stageUntil - duration : Date.now()) + COUNT_MS
}

export { CHOICE_MS, COUNT_MS, FINAL_MS, RESULT_MS, clearIntermission, intermission, scoreCountEnd }
