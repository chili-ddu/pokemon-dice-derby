import { decodeClip, playEffect, soundBuffers } from '../audio/sound.js'
import { COUNT_MS, scoreCountEnd, startScoreClock } from '../game/rounds.js'
import { gameState } from '../game/state.js'
import { locale, ui } from '../locales/language.js'
import { reduce } from '../stadium/track.js'
import { recordState, saveResult } from '../storage/records.js'
import { raceLabel } from './board.js'
import { ordinal, participant, setOrdinal } from './common.js'
import { info, openDialog } from './dialog.js'
import { element } from './dom.js'
import { body, modal } from './elements.js'
import { markBotName, seatChip } from './lobby.js'
import { racePodium, showResultCountdown } from './podium.js'
import { onlineDraft } from './trainers.js'
import { viewport } from './viewport.js'

function scoreRow(p, s) {
  const line = element('div', undefined, 'score-line'),
    player = element('span', undefined, 'score-player')
  const name = element('b', participant(p.id)),
    value = element('strong')
  // Include awards between races and cap the visible deduction at the available balance.
  const from =
    gameState.match.roundLog?.[gameState.match.round - 2]?.results[p.id]?.total ?? s.total - s.change
  const gained = s.wins + s.cardChips + (s.total - s.change - from)
  const lost = from + gained - s.total
  const gain = element('small', gained, gained ? 'gain' : 'level')
  const loss = element('small', lost, lost ? 'loss' : 'level')
  for (const chip of [gain, loss]) chip.append(element('span', 'pt', 'pt-unit'))
  name.title = name.textContent
  if (p.bot) markBotName(name)
  const badge = ordinal(null),
    shift = element('span', undefined, 'rank-shift')
  player.append(badge, seatChip(p.id), name, shift)
  line.append(player, gain, loss, value)
  gain.setAttribute('aria-label', ui('획득') + ' ' + gained + 'pt')
  loss.setAttribute('aria-label', ui('손실') + ' ' + lost + 'pt')
  line.dataset.net = s.total === from ? 'same' : s.total > from ? 'up' : 'down'
  return { line, badge, shift, value, from, total: s.total }
}
function animateScores(scores) {
  const table = gameState.match,
    round = table.round
  const rows = table.players.map((p) => scoreRow(p, table.scores[p.id]))
  for (const r of rows) r.startRank = 1 + rows.filter((o) => o.from > r.from).length
  let order = [],
    lastPhase = '',
    lastTick = -1,
    end = scoreCountEnd(),
    synced = !!table.stageUntil
  const ramp = (ms, start, span) => {
    const v = Math.max(0, Math.min(1, (ms - start) / span))
    return v * v * (3 - 2 * v)
  }
  function draw() {
    if (
      !scores.isConnected ||
      !modal.open ||
      gameState.match !== table ||
      round !== table.round ||
      table.phase !== 'settled'
    )
      return
    // Guests may see the crossing before the host broadcasts the result deadline.
    if (!synced && table.stageUntil) {
      end = scoreCountEnd()
      synced = true
    }
    const ms = reduce.matches ? COUNT_MS : COUNT_MS + Date.now() - end
    const totalStart = 2000
    const phase =
      ms < 250 ? 'start' : ms < 1100 ? 'gain' : ms < totalStart ? 'loss' : ms < COUNT_MS ? 'total' : 'done'
    const phaseChanged = phase !== lastPhase
    if (phaseChanged) {
      scores.dataset.phase = phase
      lastPhase = phase
    }
    // Reveal both chips before applying the net change once to the previous total.
    const progress = ramp(ms, totalStart, COUNT_MS - totalStart - 350)
    let changed = phaseChanged
    for (const r of rows) {
      const n = r.from + Math.round((r.total - r.from) * progress)
      if (r.n === n) continue
      r.n = n
      changed = true
      r.value.textContent = n + 'pt'
      r.value.setAttribute('aria-label', ui('누적') + ' ' + n + 'pt')
    }
    if (changed && phase === 'total' && Math.floor(ms / 145) !== lastTick) {
      lastTick = Math.floor(ms / 145)
      playEffect('tick', 0.28)
    }
    if (changed) {
      // Keep equal scores in their existing order until one actually pulls ahead.
      const next = (order.length ? order : rows).slice().sort((a, b) => b.n - a.n)
      const moved = order.length && next.some((r, i) => order[i] !== r)
      const before = moved && ms < COUNT_MS ? next.map((r) => r.line.getBoundingClientRect().top) : null
      if (!order.length || moved) {
        for (const r of next) r.move?.cancel()
        scores.append(...next.map((r) => r.line))
      }
      let rank = 1
      const after = before && next.map((r) => r.line.getBoundingClientRect().top)
      next.forEach((r, i) => {
        if (i && next[i - 1].n !== r.n) rank = i + 1
        const tied = rank !== i + 1 || next[i + 1]?.n === r.n
        setOrdinal(r.badge, round === 1 && ms < totalStart ? null : rank, tied)
        const delta = round > 1 ? r.startRank - rank : 0
        if (delta !== r.delta) {
          r.delta = delta
          r.shift.textContent = delta ? (delta > 0 ? '▲' : '▼') + Math.abs(delta) : ''
          r.shift.dataset.direction = delta > 0 ? 'up' : 'down'
          r.shift.setAttribute(
            'aria-label',
            delta
              ? locale.english
                ? (delta > 0 ? 'Up ' : 'Down ') + Math.abs(delta)
                : Math.abs(delta) + '계단 ' + (delta > 0 ? '상승' : '하락')
              : '',
          )
        }
        if (!before) return
        const dy = (before[i] - after[i]) / viewport.gameScale
        if (Math.abs(dy) < 0.5) return
        // Restart from the visible position if a second overtake interrupts the first.
        r.move = r.line.animate(
          [
            {
              transform: 'translateY(' + dy + 'px)',
              zIndex: dy > 0 ? 2 : 1,
              boxShadow: '0 2px 5px #51360d26',
            },
            { transform: 'translateY(0)', zIndex: dy > 0 ? 2 : 1, boxShadow: '0 0 0 #51360d00' },
          ],
          { duration: Math.min(340, COUNT_MS - ms), easing: 'cubic-bezier(.22,.7,.3,1)' },
        )
      })
      order = next
    }
    if (ms < COUNT_MS) requestAnimationFrame(draw)
  }
  draw()
}
function resultsDialog() {
  if (gameState.match.phase === 'draft') {
    onlineDraft()
    return
  }
  if (gameState.match.phase !== 'settled') return
  const last = gameState.match.round === 4
  if (last) {
    saveResult()
    delete soundBuffers.race
    delete soundBuffers.finish
    decodeClip('lobby')
  }
  startScoreClock()
  openDialog(last ? 'FINAL STANDINGS' : raceLabel(), { dismissible: false })
  const podium = racePodium()
  body.append(podium)
  const scores = element('div', undefined, 'score-board'),
    head = element('div', undefined, 'score-head')
  for (const label of ['참가자', '획득', '손실', '누적']) head.append(element('span', ui(label)))
  scores.append(head)
  body.append(scores)
  animateScores(scores)
  if (last && recordState.recordError) info(ui('전적을 저장하지 못했어. 브라우저 저장 공간을 확인해 줘.'))
  showResultCountdown(podium)
}

export { resultsDialog }
