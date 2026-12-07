# Pokémon Dice Derby

[게임 열기](https://chili-ddu.github.io/pokemon-dice-derby/)

친구들과 한 경기장에서 포켓몬 경주를 응원하는 비공식 팬 게임입니다. 휴대폰에서는 세로와 가로 모드를 모두 지원합니다. 칩과 포인트는 게임 안에서만 쓰이며 구매, 환전, 현금 보상 기능이 없습니다.

## 플레이

1. 같은 링크로 접속한 뒤 플레이어 명단의 ＋를 눌러 참가합니다. 한 방에서 최대 8명이 플레이할 수 있습니다. 경기 중에 들어오면 관전합니다.
2. 처음 접속한 사람이 방장입니다. 관전 중에도 방장을 맡을 수 있습니다. 빈자리에 봇을 추가할 수 있습니다. 두 명 이상이 참가하고 모두 준비하면 대회를 시작합니다.
3. 경기 중 베팅할 카드를 누르고 칩을 고릅니다. 주사위 상자를 위아래로 쓸어 경기장 높이를 조절합니다.
4. 첫 세 경기 뒤에는 트레이너 카드 2장 중 1장을 선택합니다. 20초 동안 마지막으로 고른 카드가 확정됩니다. 4경기 누적 포인트로 최종 순위를 정합니다.

## 연결과 기록

모두가 한 공개 대기실을 공유합니다. 봇을 제외한 접속 정원은 24명입니다. 8명이 경기에 참가하면 16명이 관전할 수 있습니다. 새로고침한 사람의 자리는 잠시 보존하며, 경기 참가자의 자리는 대회가 끝날 때까지 유지합니다. 닉네임과 채팅 내용은 다른 참가자와 관전자에게 보이므로 개인정보를 입력하지 마세요. 전적과 설정은 브라우저에 저장되며 기기나 브라우저를 바꾸면 자동으로 옮겨지지 않습니다. 접속과 진행 상태 복구에는 임시 저장소도 사용합니다.

채팅은 0.8초 간격으로 보낼 수 있습니다.

게임은 PeerJS와 WebRTC를 통해 브라우저끼리 연결됩니다. 방장 브라우저가 경기 진행을 담당합니다. 접속과 경기 시작 시 전체 상태를 받은 뒤 변경된 항목을 동기화합니다. 동기화가 누락되면 전체 상태를 다시 받습니다. 네트워크 환경이나 연결 서비스 상태에 따라 접속이 제한될 수 있습니다.

## 로컬 실행

Node.js 24와 npm을 사용합니다. 저장소 루트에서 다음 명령을 실행하고 Vite가 출력하는 주소를 엽니다.

```sh
npm ci
npm run dev
```

- `npm test`로 경기 규칙, 동기화, 트랙 위치와 전적 호환성을 검사합니다.
- `npm run check`는 TypeScript 모듈의 타입을 검사합니다. 화면과 경기 진행 코드는 JavaScript 모듈로 유지합니다.
- `npm run build`로 타입 검사 후 정적 사이트를 `dist/`에 생성합니다. `npm run preview`로 빌드 결과를 확인합니다.

## 구조

- `index.html`에 기본 화면과 SVG 템플릿이 있습니다. `src/main.ts`에서 화면 크기와 채팅 입력을 준비하고 `src/start.js`에서 경기장을 시작합니다.
- `src/game/`에서 주사위, 베팅 판정, 경기 진행을 관리합니다. `src/data/`에는 선수와 배당, 봇 성향과 트레이너 카드가 있습니다. 저장된 경기와 호환되도록 카드 순서를 유지합니다.
- `src/stadium/`과 `src/dice/`에서 중계 카메라, 3D 배경과 주사위를 그립니다. 화면상 이동 거리는 베팅 판정에 쓰는 칸 수와 분리됩니다.
- `src/network/`에서 PeerJS 연결, 방장 이전과 변경 사항 동기화를 담당합니다. `src/storage/`에는 전적, 설정, 재접속 기록이 있습니다.
- `src/ui/`, `public/styles/`, `src/locales/`에서 화면, 테마, 번역을 관리합니다. 음원과 애니메이션은 `src/assets/`, 정적 이미지는 `public/images/`에 있습니다.

## GitHub Pages

공개 주소는 `/pokemon-dice-derby/`로 유지합니다. 이전 주소에서 저장한 전적과 방 식별자를 계속 사용하도록 저장 키에 기존 경로를 유지합니다.

개발 소스는 `main`에서 관리합니다. GitHub Pages는 `gh-pages` 브랜치의 루트에서 게시합니다. 배포할 때는 `npm test`와 `npm run build`를 실행한 뒤 `dist/` 안의 파일을 `.nojekyll`과 함께 게시 브랜치 루트에 반영합니다. `main`에 푸시해도 공개 게임은 자동으로 변경되지 않습니다.

## Credits

- 관중 환호는 GoGo의 [Sports Crowd](https://soundbible.com/1881-Sports-Crowd.html)에서 5초를 발췌해 음량과 페이드를 조절했습니다. [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
- 대기실은 MintoDog의 [Sunny City](https://opengameart.org/content/sunny-city), 결승은 [Racing Game Finish & Jingle](https://opengameart.org/content/racing-game-finish-jingle)의 Race Finish Good, Race Finish Best를 사용합니다. 모두 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)입니다.
- 카드·칩·주사위와 UI 효과음은 Kenney의 [Casino Audio](https://opengameart.org/content/54-casino-sound-effects-cards-dice-chips)와 [Interface Sounds](https://opengameart.org/content/interface-sounds)에서 가져왔습니다. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)
- 출발 신호는 Stephan Schutze의 [Starting Pistol](https://soundbible.com/1768-Starting-Pistol.html)을 [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)으로 사용합니다. 음량을 조절하고 MP3로 재인코딩했습니다.
- 베팅 마감 임박과 마감 종소리는 PWL의 [Bell dings/chimes](https://opengameart.org/content/bell-dingschimes) 중 bell_ding1.wav를 다듬어 MP3로 변환했습니다. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)
- 경주 음악은 MintoDog의 [Joyful Jungle](https://opengameart.org/content/joyful-jungle)과 [Sky Blue Street Climax](https://opengameart.org/content/sky-blue-street)입니다. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)으로 공개된 두 곡의 음량을 조절하고 MP3로 재인코딩했습니다.
- Pokémon 및 관련 캐릭터와 이미지의 권리는 각 권리자에게 있습니다. 이 프로젝트는 공식 제품이 아니며 Nintendo, Creatures, GAME FREAK 및 The Pokémon Company와 제휴 관계가 없습니다.
- 게임 규칙은 John D. Clair의 보드게임 *Ready Set Bet*에서 영감을 받았습니다.
- [Pokémon Showdown 트레이너 스프라이트](https://play.pokemonshowdown.com/sprites/trainers/) 중 풍과 란, 단델, 볼가이, 채두, 어니언은 **Brumirage**가, 릴리에와 글라디오는 **Beliot419**가 제작했습니다.
- [PMDCollab / SpriteCollab](https://github.com/PMDCollab/SpriteCollab/tree/master/portrait) 포켓몬 초상화 · CHUNSOFT, 0palite, baronessfaron, Deltex12, Emmuffin, JemDragons, JFain, LT, Top_Kec, G〜 · [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).
- [PMDCollab / SpriteCollab](https://github.com/PMDCollab/SpriteCollab/tree/master/sprite) 단상 포즈와 점프 동작 · CHUNSOFT, baronessfaron, bwappi, Grimlin, Emboarger, 199989579682414592. 정면과 대각선 프레임을 추려 단상에 맞게 점프 높이를 조정했습니다. [원본별 크레딧 및 이용 조건](https://github.com/PMDCollab/SpriteCollab) · [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).
- PeerJS와 물리 엔진의 라이선스 고지는 `src/vendor/`의 각 파일에 포함되어 있습니다.
