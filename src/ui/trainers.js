import { teamWalks } from '../assets/sprites.js'
import { playEffect } from '../audio/sound.js'
import { teams } from '../data/entrants.js'
import { vipCatalog } from '../data/trainers.js'
import { sideReward } from '../game/betting.js'
import { CHOICE_MS, finalizeVip, intermission, ownsClock, schedulePhase } from '../game/rounds.js'
import { gameState } from '../game/state.js'
import { locale, ui } from '../locales/language.js'
import { handleAction } from '../network/actions.js'
import { isLeader, mySeat, session } from '../network/session.js'
import { post } from '../network/sync.js'
import { transport } from '../network/transport.js'
import { formAt, lanes } from '../stadium/runners.js'
import { energyMark } from './board.js'
import { info, openDialog } from './dialog.js'
import { control, element } from './dom.js'
import { body, byId, modal } from './elements.js'

// The illustrations share the race's own sprite sheets. Only decorative SVG
// geometry and numeric game constants go in the art, never participant names.
function vipIcon(index) {
  const [, id, name] = formAt(lanes[index]),
    icon = element('img', undefined, 'vip-icon')
  icon.src = teamWalks[id].frames[0]
  icon.alt = ui(name)
  return icon
}
function trainerTitle(card) {
  if (!locale.english) return card.title
  if (card.effect === 'extra') return (card.color === '검정' ? 'Black ' : 'White ') + card.value
  if (card.effect === 'pig') return 'Stack a ' + card.value
  return {
    dice: 'Lucky ends',
    late: 'Late bet',
    fav: 'Fan',
    high: 'Win boost',
    side: 'Podium bonus',
    gift: 'Gift',
    risk: 'High stakes',
  }[card.effect]
}
function vipTitle(id) {
  const card = vipCatalog[id]
  const members = card.pair ?? (card.lane != null ? [card.lane] : [])
  return members.length
    ? members.map((i) => ui(formAt(lanes[i])[2])).join('·') + ' ' + trainerTitle(card)
    : trainerTitle(card)
}
// Repeated cards share artwork. Card IDs stay stable for saved games and peers.
function trainerTemplate(id) {
  const artId = { 13: 12, 14: 12, 21: 20, 25: 24, 26: 24, 31: 30 }[id] ?? id
  return byId('trainer-' + artId)
}
function trainerScene(template, card) {
  const scene = template.content.firstElementChild.cloneNode(true)
  const coach = scene.querySelector('.coach')
  if (coach) coach.alt = ui(coach.alt)
  const members = card.pair ?? [card.lane]
  scene.querySelectorAll('.vip-pokemon').forEach((img, index) => {
    const [, art] = formAt(lanes[members[index]])
    img.src = teamWalks[art].frames[0]
  })
  return scene
}
function drawVip(node, id, pick) {
  const card = vipCatalog[id],
    amount = [9, 6, 4][pick]
  const template = trainerTemplate(id),
    trainer = ui(template.dataset.name)
  let title = trainerTitle(card),
    rule,
    pay
  if (card.color === '검정') node.dataset.dark = ''
  if (locale.english) {
    switch (card.effect) {
      case 'extra':
        rule = 'Extra ' + card.value + ' chip each race'
        pay =
          card.value === 2
            ? 'No penalty'
            : card.fee
              ? 'Miss: +' + card.fee + 'pt penalty'
              : 'Standard penalty'
        break
      case 'dice':
        rule = 'Each roll of 2 or 12'
        pay = '+1pt instantly'
        break
      case 'late':
        rule = 'Bet after closing until the first finish'
        pay = 'Late bets allowed'
        break
      case 'fav':
        title = ui(formAt(lanes[card.lane])[2]) + ' fan'
        rule = 'Earn 1pt each time this racer rolls'
        break
      case 'high':
        rule = 'Boost the multiplier on winning 1st bets'
        break
      case 'side':
        title = card.pair.map((i) => ui(formAt(lanes[i])[2])).join(' · ')
        rule = 'Rewards for each 1st / 2nd / 3rd'
        break
      case 'gift':
        rule = 'Pick 1: 9pt · 2: 6pt · 3: 4pt'
        pay = '+' + amount + 'pt instantly'
        break
      case 'pig':
        rule = 'Place a ' + card.value + ' on a single rival chip'
        pay = 'Once per race'
        break
      case 'risk':
        rule = 'Extra points or penalties per chip'
        pay = 'Hit +2pt · Miss −1pt'
        break
    }
  } else
    switch (card.effect) {
      case 'extra':
        rule = '매 경기 ' + card.value + ' 토큰을\n하나 더 사용해.'
        pay =
          card.value === 2
            ? '칸 벌금 면제'
            : card.fee
              ? '실패 시 벌금 +' + card.fee + 'pt'
              : '기본 벌금만 적용'
        break
      case 'dice':
        rule = '주사위 합이\n2 또는 12일 때마다'
        pay = '즉시 +1pt'
        break
      case 'late':
        rule = '마감 후에도 첫 선수가\n결승선을 넘기 전까지'
        pay = '추가 베팅 가능'
        break
      case 'fav': {
        const name = formAt(lanes[card.lane])[2]
        const subject = (name.charCodeAt(name.length - 1) - 0xac00) % 28 ? '이' : '가'
        title = name + ' 응원'
        rule = name + subject + ' 뽑힐 때마다\n1pt씩 적립해.'
        pay = ''
        break
      }
      case 'high':
        rule = '개별 1위 베팅 적중 시\n팀별로 배율 추가'
        pay = ''
        break
      case 'side':
        title = card.pair.map((i) => formAt(lanes[i])[2]).join(' · ')
        rule = '각각 입상하면 순위별로\n1위 / 2위 / 3위 보상'
        pay = ''
        break
      case 'gift':
        rule = '첫 카드 9pt · 두 번째 6pt\n세 번째 4pt'
        pay = '즉시 +' + amount + 'pt'
        break
      case 'pig':
        rule = '상대 칩이 하나인 칸에\n' + card.value + ' 토큰을 겹쳐 놓아.'
        pay = '경주당 1번'
        break
      case 'risk':
        rule = '베팅한 토큰마다\n보상과 벌금이 늘어.'
        pay = '적중 +2pt · 실패 −1pt'
        break
    }
  node.classList.add('vip-card')
  node.dataset.art = card.effect
  const description = locale.english
    ? [rule, pay, card.effect === 'fav' ? 'Bonus lost if Mimikyu wins' : ''].filter(Boolean).join('. ')
    : card.effect === 'side'
      ? card.description +
        '. ' +
        card.pair.map((i) => formAt(lanes[i])[2] + ' ' + sideReward(i).join('·') + 'pt').join(', ')
      : card.description
  node.setAttribute(
    'aria-label',
    trainer +
      ' · ' +
      vipTitle(id) +
      '. ' +
      description +
      (!locale.english && card.effect === 'gift' ? ' 지급액 ' + amount + 'pt.' : ''),
  )
  const inner = element('span', undefined, 'vip-inner'),
    copy = element('span', undefined, 'vip-copy')
  const heading = element('strong', title)
  copy.append(heading, element('span', rule, 'vip-rule'))
  const ribbon = element('span', undefined, 'vip-pay')
  if (pay) ribbon.append(element('span', pay, 'trainer-effect'))
  if (card.effect === 'fav' || card.effect === 'side') {
    const line = (lane, text) => {
      const row = element('span', undefined, 'vip-line')
      row.append(vipIcon(lane), element('span', text, 'trainer-effect'))
      ribbon.append(row)
    }
    if (card.effect === 'fav') line(4, locale.english ? 'Wins: lose bonus' : '우승 시 소멸')
    else for (const lane of card.pair) line(lane, sideReward(lane).join(' / ') + 'pt')
  }
  if (card.effect === 'high') {
    ribbon.classList.add('vip-boost')
    for (const key of ['빨강', '주황', '파랑']) {
      const team = teams[key],
        boost = element('span')
      boost.append(energyMark(team), '+' + team.bonus)
      ribbon.append(boost)
    }
  }
  const top = element('span', undefined, 'vip-top')
  top.append(element('span', trainer, 'trainer-name'), byId('trainerCap').content.cloneNode(true))
  inner.append(top, trainerScene(template, card), copy, ribbon)
  node.replaceChildren(inner)
  return node
}
function showOwnedVip(player) {
  if (!player?.cards.length) return
  const row = element('div', undefined, 'vip-owned')
  player.cards.forEach((id, i) => row.append(drawVip(element('div'), id, i)))
  body.append(row)
}
function choiceDialog(id) {
  clearInterval(intermission.draftTicker)
  const offer = gameState.match.deals[id],
    table = gameState.match,
    round = gameState.match.round
  openDialog(offer ? ui('트레이너 카드 선택') : ui('다음 경주 준비'), { dismissible: false })
  let selected = table.pendingVip?.[id]
  const bar = element('div', undefined, 'choice-clock'),
    caption = element('span'),
    seconds = element('b')
  const rail = element('div', undefined, 'choice-rail'),
    fill = element('div')
  rail.append(fill)
  bar.append(caption, seconds)
  body.append(bar, rail)
  function tick() {
    if (
      !modal.open ||
      !bar.isConnected ||
      gameState.match !== table ||
      gameState.match.phase !== 'draft' ||
      round !== gameState.match.round
    ) {
      clearInterval(intermission.draftTicker)
      return
    }
    const left = Math.max(0, gameState.match.stageUntil - Date.now())
    caption.textContent = offer
      ? selected == null
        ? ui('한 장을 골라 줘.')
        : ui('시간이 끝날 때까지 바꿀 수 있어.')
      : ui('트레이너 카드 선택 중')
    seconds.textContent = Math.ceil(left / 1000) + (locale.english ? 's' : '초')
    fill.style.transform = 'scaleX(' + Math.min(1, left / CHOICE_MS) + ')'
    bar.classList.toggle('urgent', left <= 5000)
    if (!left) for (const b of body.querySelectorAll('.offer')) b.disabled = true
  }
  if (offer) {
    const pair = element('div', undefined, 'vip-pair')
    body.append(pair)
    const mark = () => {
      for (const [index, b] of [...pair.children].entries()) {
        b.setAttribute('aria-pressed', String(offer[index] === selected))
      }
    }
    for (const c of offer) {
      const b = control(
        undefined,
        () => {
          if (
            gameState.match !== table ||
            round !== gameState.match.round ||
            gameState.match.phase !== 'draft' ||
            !gameState.match.deals[id]?.includes(c)
          )
            return
          if (Date.now() >= gameState.match.stageUntil) {
            if (ownsClock()) finalizeVip()
            return
          }
          if (!session.connected || session.room.handoff || mySeat() !== id) return
          const action = { kind: 'vip', card: c, game: session.room.gameId, round }
          if (isLeader()) handleAction(session.me, action)
          else if (!post(transport.link, action)) return
          if (
            gameState.match !== table ||
            round !== gameState.match.round ||
            gameState.match.phase !== 'draft'
          )
            return
          if (selected !== c) playEffect('trainer', 0.53)
          selected = c
          mark()
          tick()
        },
        'offer',
      )
      pair.append(drawVip(b, c, table.players[id].cards.length))
    }
    mark()
    body.append(
      element('small', ui('마지막에 고른 카드가 확정돼. 고르지 않으면 무작위로 받아.'), 'choice-tip'),
    )
  } else {
    info(ui('시간이 끝나면 다음 경주가 시작돼.'))
  }
  tick()
  intermission.draftTicker = setInterval(tick, 160)
}
function onlineDraft() {
  if (gameState.match.phase !== 'draft') return
  if (!gameState.match.stageUntil && ownsClock()) gameState.match.stageUntil = Date.now() + CHOICE_MS
  schedulePhase()
  choiceDialog(mySeat())
}

export { drawVip, onlineDraft, showOwnedVip, vipTitle }
