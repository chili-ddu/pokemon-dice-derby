const teams = {
  파랑: { name: '물결', energy: 'Water', bonus: 3, ink: '#1965a2', odds: 5 },
  주황: { name: '번개', energy: 'Lightning', bonus: 2, ink: '#aa5108', odds: 3 },
  빨강: { name: '불꽃', energy: 'Fire', bonus: 1, ink: '#b52e29', odds: 2 },
  검정: { name: '고스트', energy: 'Psychic', bonus: 0, ink: '#373442', odds: 4 },
}
// Each form is [wins in this tournament, sprite ID, name]. The form stays fixed for the entire race.
const entrants = [
  [
    '2,3',
    '파랑',
    [
      [0, 129, '잉어킹'],
      [1, 130, '갸라도스'],
    ],
  ],
  [
    '4',
    '파랑',
    [
      [0, 7, '꼬부기'],
      [1, 8, '어니부기'],
      [2, 9, '거북왕'],
    ],
  ],
  [
    '5',
    '주황',
    [
      [0, 25, '피카츄'],
      [1, 26, '라이츄'],
    ],
  ],
  [
    '6',
    '빨강',
    [
      [0, 58, '가디'],
      [1, 59, '윈디'],
    ],
  ],
  ['7', '검정', [[0, 778, '따라큐']]],
  [
    '8',
    '빨강',
    [
      [0, 4, '파이리'],
      [1, 5, '리자드'],
      [2, 6, '리자몽'],
    ],
  ],
  ['9', '주황', [[0, 417, '파치리스']]],
  [
    '10',
    '파랑',
    [
      [0, 54, '고라파덕'],
      [1, 55, '골덕'],
    ],
  ],
  [
    '11,12',
    '파랑',
    [
      [0, 393, '팽도리'],
      [1, 394, '팽태자'],
      [2, 395, '엠페르트'],
    ],
  ],
]
function laneName(label) {
  return /^\d+$/.test(label) ? label + '번' : label + ' 레인'
}
const laneColors = entrants.map((entry) => entry[1])

export { entrants, laneColors, laneName, teams }
