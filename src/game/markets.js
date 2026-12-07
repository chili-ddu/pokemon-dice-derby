import { atFinishRemaining, distanceLabel } from './rules.ts'

const rocketEnglish = [
  [
    'All within ' + atFinishRemaining(6),
    'All racers finish within ' + atFinishRemaining(6) + ' of the line',
  ],
  [
    '2+ with ≥ ' + atFinishRemaining(3) + ' left',
    'At least two racers have ' + atFinishRemaining(3) + ' or more left',
  ],
  ['1·3위 gap ≤ ' + distanceLabel(3), 'Gap between 1위 and 3위 is at most ' + distanceLabel(3)],
  ['1·2위 gap ' + distanceLabel(1), 'Gap between 1위 and 2위 is ' + distanceLabel(1)],
  ['1·2위 gap ≥ ' + distanceLabel(6), 'Gap between 1위 and 2위 is at least ' + distanceLabel(6)],
]
const exoticRules = [
  [
    '전원 결승선까지 ' + atFinishRemaining(6) + ' 이내',
    6,
    2,
    (s) => Math.min(...s) >= 6,
    '모든 포켓몬이 결승선에서 ' + atFinishRemaining(6) + ' 이내에 있으면 적중',
  ],
  [
    atFinishRemaining(3) + ' 이상 남은 포켓몬 2마리 이상',
    4,
    1,
    (s) => s.filter((p) => p <= 3).length >= 2,
    '결승까지 ' + atFinishRemaining(3) + ' 이상 남은 포켓몬이 두 마리 이상이면 적중',
  ],
  [
    '1·3위 간격 ' + distanceLabel(3) + ' 이내',
    5,
    3,
    (_, order) => order[0] - order[2] <= 3,
    '1위와 3위의 간격이 ' + distanceLabel(3) + ' 이내면 적중',
  ],
  [
    '1·2위 ' + distanceLabel(1) + ' 차이',
    5,
    3,
    (_, order) => order[0] - order[1] === 1,
    '1위와 2위의 차이가 ' + distanceLabel(1) + '면 적중',
  ],
  [
    '1·2위 ' + distanceLabel(6) + ' 이상 차이',
    4,
    2,
    (_, order) => order[0] - order[1] > 5,
    '1위와 2위의 차이가 ' + distanceLabel(6) + ' 이상이면 적중',
  ],
]

export { exoticRules, rocketEnglish }
