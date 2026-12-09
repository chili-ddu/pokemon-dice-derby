// Online bots have a seat but no peer. The room server runs their decisions.
const stadiumBots = [
  { name: '빛나', style: '팀 응원', turns: [0, 8, 18, 27], vip: ['side', 'extra', 'fav'], type: 'team' },
  {
    name: '지우',
    style: '고배당 도전',
    turns: [0, 9, 19, 32],
    vip: ['high', 'risk', 'extra'],
    type: 'long',
  },
  {
    name: '웅이',
    style: '안전 선호',
    turns: [4, 13, 23, 35],
    vip: ['late', 'gift', 'extra'],
    type: 'safe',
  },
  { name: '이슬', style: '선두 추격', turns: [12, 21, 30, 39], vip: ['late', 'fav', 'high'], type: 'form' },
  {
    name: '레드',
    style: '맞대결 집중',
    turns: [6, 15, 24, 34],
    vip: ['extra', 'late', 'pig'],
    type: 'duel',
  },
  {
    name: '난천',
    style: '결승 분석',
    turns: [10, 17, 26, 37],
    vip: ['extra', 'late', 'dice'],
    type: 'finish',
  },
  {
    name: '목호',
    style: '균형형',
    turns: [3, 11, 20, 30, 38],
    vip: ['extra', 'high', 'gift'],
    type: 'balanced',
  },
  {
    name: '마티스',
    style: '연속 보너스',
    turns: [2, 9, 17, 26, 34],
    vip: ['high', 'fav', 'dice'],
    type: 'combo',
  },
  {
    name: '봄이',
    style: '분산 투자',
    turns: [1, 7, 16, 23, 32],
    vip: ['extra', 'side', 'gift'],
    type: 'spread',
  },
  {
    name: '초련',
    style: '인기픽 추종',
    turns: [8, 15, 22, 29, 36],
    vip: ['pig', 'late', 'extra'],
    type: 'crowd',
  },
  {
    name: '성호',
    style: '후반 승부',
    turns: [5, 16, 28, 35, 39],
    vip: ['late', 'extra', 'risk'],
    type: 'reserve',
  },
  {
    name: '민화',
    style: '역전 후보',
    turns: [7, 13, 20, 27, 34],
    vip: ['high', 'side', 'extra'],
    type: 'chaser',
  },
]

export { stadiumBots }
