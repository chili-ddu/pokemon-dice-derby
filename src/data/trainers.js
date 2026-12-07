const vipCatalog = []
function vip(effect, title, description, extra = {}, copies = 1) {
  for (let i = 0; i < copies; i++) vipCatalog.push({ effect, title, description, ...extra })
}
for (const color of ['흰색', '검정'])
  for (let value = 2; value <= 7; value++) {
    const fee = [0, 0, 0, 0, 1, 2, 3, 5][value]
    vip(
      'extra',
      color + ' ' + value + ' 토큰',
      '매 경주에 토큰 1개 추가. ' +
        (value === 2
          ? '이 토큰의 실패 벌금은 0pt.'
          : fee
            ? '실패하면 표시 벌금에 ' + fee + 'pt 추가.'
            : '실패하면 칸의 벌금만 지불.'),
      { value, fee, color },
    )
  }
vip('dice', '양 끝 주사위', '합이 2 또는 12일 때마다 1pt를 받아.', {}, 3)
vip('late', '마지막 베팅', '베팅 마감 후에도 결승 전까지 베팅할 수 있어.')
for (const lane of [1, 7, 0, 8])
  vip('fav', '응원', '주사위로 이 선수가 선택될 때마다 1pt 적립. 따라큐가 우승하면 소멸해.', { lane })
vip('high', '우승 프리미엄', '우승 칸 적중 시 불꽃 +1배, 번개 +2배, 물결 +3배.', {}, 2)
for (const pair of [
  [2, 3],
  [5, 6],
])
  vip('side', '보너스', '1·2·3위 보상', { pair })
vip('gift', '축하 보너스', '첫 카드로 고르면 9pt, 두 번째면 6pt, 세 번째면 4pt를 즉시 받아.', {}, 3)
for (const value of [2, 3, 4])
  vip(
    'pig',
    value + ' 토큰 겹치기',
    '경주당 한 번, 상대 토큰 하나가 있는 칸에 ' + value + ' 토큰을 겹쳐 놓을 수 있어.',
    { value },
  )
vip('risk', '승부사', '적중 토큰마다 2pt 추가, 실패 토큰마다 1pt 추가 지불.', {}, 2)

export { vipCatalog }
