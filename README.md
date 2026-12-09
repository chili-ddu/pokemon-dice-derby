# Pokémon Dice Derby

[게임 열기](https://chili-ddu.github.io/pokemon-dice-derby/)

친구들과 한 경기장에서 포켓몬 경주를 응원하는 비공식 팬 게임입니다. 휴대폰에서는 세로와 가로 모드를 모두 지원합니다. 칩과 포인트는 게임 안에서만 쓰이며 구매, 환전, 현금 보상 기능이 없습니다.

## 플레이

1. 첫 화면에서 **CREATE**를 누르고 대기실에서 **초대 링크 복사**를 눌러 친구에게 주소를 보냅니다. 방을 만든 사람은 첫 번째 플레이어 자리에 자동으로 앉습니다. 초대받은 사람은 관전자로 입장하고 ＋를 눌러 참가합니다. 한 방에서 최대 8명이 플레이할 수 있습니다. 경기 중에 들어오면 관전합니다.
2. 방을 만든 사람이 방장입니다. 관전 중에도 방장을 맡을 수 있습니다. 빈자리에 봇을 추가할 수 있습니다. 두 명 이상이 참가하고 모두 준비하면 대회를 시작합니다.
3. 경기 중 베팅할 카드를 누르고 칩을 고릅니다. 주사위 상자를 위아래로 쓸어 경기장 높이를 조절합니다.
4. 첫 세 경기 뒤에는 트레이너 카드 2장 중 1장을 선택합니다. 20초 동안 마지막으로 고른 카드가 확정됩니다. 4경기 누적 포인트로 최종 순위를 정합니다.

## 연결과 기록

방마다 독립적인 초대 링크를 사용합니다. 링크를 받은 누구나 입장할 수 있으므로 함께할 사람에게만 공유하세요. 봇을 제외한 접속 정원은 24명입니다. 8명이 경기에 참가하면 16명이 관전할 수 있습니다. 새로고침한 사람의 자리는 잠시 보존하며, 경기 참가자의 자리는 대회가 끝날 때까지 유지합니다. 닉네임과 채팅 내용은 다른 참가자와 관전자에게 보이므로 개인정보를 입력하지 마세요. 전적과 설정은 브라우저에 저장되며 기기나 브라우저를 바꾸면 자동으로 옮겨지지 않습니다. 중계 서버는 재접속에 필요한 최신 경기 상태 한 건을 방별로 보관합니다.

브라우저 프로필에 저장된 식별 정보로 본인을 구분합니다. 저장소를 공유하는 탭에서 같은 방 링크를 다시 열면 기존 자리와 전적을 이어받고 이전 연결은 종료됩니다. 브라우저나 프로필이 다르거나 사이트 데이터를 지우면 기존 본인임을 확인할 수 없습니다. 채팅과 재접속 정보는 방별로 구분합니다. 채팅은 0.8초 간격으로 최대 60자까지 보낼 수 있습니다.

동시에 최대 10개 방을 운영합니다. 복구를 기다리는 방도 포함합니다. 경기·대기실 상태 변경이나 채팅이 10분 동안 없으면 방이 닫힙니다. 연결 확인 신호는 활동으로 세지 않습니다.

같은 공인 IP에서 CREATE를 다시 누르면 그 IP에서 직전에 만든 방의 개설자가 여전히 방장일 때 이전 접속을 종료합니다. 같은 와이파이의 다른 사람도 해당할 수 있습니다. 기존 방에 다른 사람이 있으면 즉시 방장을 승계하고, 혼자였다면 이전 방을 닫습니다. 방장을 이미 넘겼다면 후임 방장은 유지합니다. 10개 방이 차 있어 기존 방을 유지하며 새 방을 열 수 없는 경우 새 요청만 거절합니다. 초대 링크 입장에는 이 교체 규칙을 적용하지 않습니다.

방장이 연결을 끊으면 5초 동안 재접속을 기다립니다. 그 뒤에는 연결된 플레이어를 우선으로, 플레이어가 없으면 관전자 중에서 다음 방장을 지정합니다. 전원이 나가면 30초 동안 기존 멤버만 복귀할 수 있습니다. 이후에는 서버가 방을 삭제하며 기존 초대 링크로 방을 다시 만들 수 없습니다. 첫 입장이 15초 안에 완료되지 않으면 다시 시도하거나 홈으로 돌아갈 수 있습니다.

모든 브라우저는 WebSocket으로 Cloudflare Worker에 직접 연결합니다. 방장이 접속을 끊어도 다른 사람이 남아 있으면 경기는 계속됩니다.

| 구분 | 담당하는 일 |
| --- | --- |
| 방장 | 좌석 잠금, 봇 추가·제거, 관전 이동, 방장 넘기기, 대회 시작을 요청합니다. 관전하면서 봇만으로 대회를 열 수도 있습니다. |
| 방별 서버 | 요청자와 권한을 확인하고 좌석을 배정합니다. 봇 추첨과 판단, 주사위 두 개의 눈, 연속 보너스, 이동과 순위, 베팅 접수·마감, 점수, 카드 배분과 시간 제한을 처리합니다. |
| 플레이어와 관전자 | 브라우저에서 경기와 소리를 재생합니다. 각자 채팅과 전적 조회를 요청할 수 있으며 참가자는 베팅과 트레이너 카드 선택을 서버에 보냅니다. |

경기 시작과 재접속 때는 전체 상태를 받습니다. 이후에는 변경분을 받고 순서가 누락되면 전체 상태를 다시 요청합니다. 서버는 주사위를 굴릴 때 결과를 확정하고, 각 브라우저가 그 눈에 맞는 물리 애니메이션을 그립니다. 베팅은 서버가 접수한 시점의 경기 상태를 따릅니다. 트레이너 카드 선택지는 본인에게만 전달합니다. 채팅과 전적 조회 응답은 경기 복구 데이터에 포함하지 않습니다.

## 로컬 실행

Node.js 24에서 `npm ci`를 실행한 뒤 터미널 두 개에서 각각 다음 명령을 실행합니다. Cloudflare 로그인은 필요하지 않습니다.

1. `npm run relay`로 로컬 Wrangler 중계 서버를 127.0.0.1의 8787 포트에 띄웁니다.
2. `npm run dev`로 Vite를 실행하고 출력된 localhost 주소를 엽니다. CREATE로 방을 만든 뒤 같은 브라우저의 다른 탭에서 초대 링크를 열면 본인 복귀를 테스트할 수 있습니다. 별도 참가자는 다른 브라우저 프로필이나 시크릿 창으로 테스트합니다.

- `npm test`로 경기 규칙, 동기화, 트랙 위치와 전적 호환성을 검사합니다. 중계 테스트는 독립된 로컬 Worker를 실행하고 실제 5초 승계와 30초 만료를 기다립니다.
- `npm run check:relay`로 업로드 없이 Worker 번들과 바인딩 구성을 확인합니다.
- `npm run check`는 TypeScript 모듈의 타입을 검사합니다. 화면과 경기 진행 코드는 JavaScript 모듈로 유지합니다.
- `npm run build`로 타입 검사 후 정적 사이트를 `dist/`에 생성합니다. `npm run preview`로 빌드 결과를 확인합니다.

## 구조

- `index.html`에 기본 화면과 SVG 템플릿이 있습니다. `src/main.ts`에서 화면 크기와 채팅 입력을 준비하고 `src/start.js`에서 경기장을 시작합니다.
- `src/game/`에서 경기 규칙과 베팅 판정, 봇의 의사결정을 관리합니다. `src/data/`에는 선수와 배당, 봇 성향과 트레이너 카드가 있습니다. 저장된 경기와 호환되도록 카드 순서를 유지합니다.
- `src/stadium/`과 `src/dice/`에서 중계 카메라, 3D 배경과 주사위를 그립니다. 화면상 이동 거리는 베팅 판정에 쓰는 칸 수와 분리됩니다.
- `src/network/`에서 WebSocket 연결, 방장 이전과 변경 사항 동기화를 담당합니다. `src/storage/`에는 전적과 설정이 있습니다.
- `worker/index.js`에서 방과 복구 타이머를 관리합니다. `worker/lobby.js`는 좌석과 권한, `worker/tournament.js`는 서버 시계와 대회 진행을 담당합니다. `wrangler.jsonc`에 Worker 이름, SQLite 기반 Durable Object, 허용 사이트와 IP별 접속 제한을 설정합니다.
- `src/ui/`, `public/styles/`, `src/locales/`에서 화면, 테마, 번역을 관리합니다. 음원과 애니메이션은 `src/assets/`, 정적 이미지는 `public/images/`에 있습니다.

## Cloudflare 게임 서버

실서비스에서 CREATE를 누를 때만 Cloudflare Turnstile을 사용합니다. 배포 전에 Turnstile 관리 화면에서 호스트 이름 `chili-ddu.github.io`로 위젯을 등록합니다. 공개 사이트 키는 프런트엔드 빌드 환경의 `VITE_TURNSTILE_SITE_KEY`에 설정합니다. 비밀 키는 Worker의 `TURNSTILE_SECRET_KEY`에만 등록합니다. Wrangler로 등록할 때는 `npx wrangler secret put TURNSTILE_SECRET_KEY`의 입력창을 사용합니다. 실제 키가 없으면 공개 방 생성이 차단됩니다. 서버에서 성공 여부, 호스트 이름과 `create_room` 동작을 확인합니다. 개발용 `LOCAL=true`는 공개 Worker에 설정하지 않습니다.

`DerbyDirectory`는 전체 방 수와 같은 IP의 생성 요청만 조정합니다. IP 원문과 초대 링크 대신 Cloudflare 내부 객체 ID를 관리합니다. 게임 메시지는 각 방의 `DerbyRoom`에서 직접 처리합니다.

방장이 경기 상태를 전송하던 버전과 통신 형식이 달라졌습니다. 기존 경기가 끝난 뒤 Worker와 웹을 함께 업데이트하고 새로고침해 새 방을 만드세요.

배포할 때는 `npx wrangler login`으로 브라우저에서 인증하고 `npx wrangler whoami`로 대상 계정을 확인합니다. `npx wrangler deploy`로 중계 서버를 먼저 게시하고 실제 주소가 `dice-derby.chili-ddu.workers.dev`인지 확인합니다. 사이트가 연결하는 주소는 `src/network/relay.js`에 있습니다. 주소가 바뀌면 프런트엔드 빌드 전에 맞춰 주세요. 계정 인증 정보는 소스나 프런트엔드 환경 변수에 저장하지 않습니다.

공개 서버는 `https://chili-ddu.github.io`에서 오는 브라우저 접속을 허용합니다. 개발용 로컬 주소 허용 옵션은 `npm run relay`에만 적용합니다. 출처 검사와 요청 제한만으로 모든 악용을 막을 수 없으므로 공개 후에는 Cloudflare의 요청 수와 SQLite 쓰기 사용량을 확인하세요.

## GitHub Pages

공개 주소는 `/pokemon-dice-derby/`로 유지합니다. 이전 주소에서 저장한 닉네임과 전적을 계속 사용하도록 저장 키에 기존 경로를 유지합니다.

개발 소스는 `main`에서 관리합니다. GitHub Pages는 `gh-pages` 브랜치의 루트에서 게시합니다. 방장이 경기 상태를 전송하던 버전과 통신 형식이 달라졌습니다. 기존 경기가 끝난 뒤 Worker와 웹을 함께 업데이트하고 새로고침해 새 방을 만드세요.

배포할 때는 `npm test`와 `npm run build`를 실행한 뒤 `dist/` 안의 파일을 `.nojekyll`과 함께 게시 브랜치 루트에 반영합니다. `main`에 푸시해도 공개 게임은 자동으로 변경되지 않습니다.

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
- 물리 엔진 라이선스 고지는 `src/vendor/dice-physics.js`에 포함되어 있습니다.
