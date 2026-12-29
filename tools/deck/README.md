# deck

Rex 창 하나를 세션 목록 | pi | q 작업으로 짠다. `sh tools/deck/install.sh` 뒤 Rex 안에서 `deck` 으로 연다.

- 가운데는 진짜 pi 창이다. 왼쪽에서 고르면 `session.swap_blocks` 로 그 pi 를 원래 창에서 데려온다. 다른 것을 고르거나 `deck` 을 끄면 제자리로 간다.
- 빈 블록 하나가 데려온 pi 의 원래 자리를 지킨다. `stage.mjs` 에 있다.
- `deck` 을 꺼도 pi 는 계속 돈다.
- 프로젝트는 폴더 하나다. 프로젝트 줄은 그 프로젝트의 치프다. 치프는 `pi --session-id chief-<폴더 이름>` 이라 꺼도 같은 대화를 잇는다. 이미 떠 있으면 새로 띄우지 않는다.
- 같은 프로젝트의 다른 pi 는 치프 아래에 들여 쓴다. 프로젝트에 들지 않은 pi 는 그 뒤에 온다.
- 연 프로젝트의 큐만 작업 칸에 보인다. 폴더, 원격 리포, 서브모듈 리포와 이름이 같은 큐다. 작업 칸에서 `a` 를 누르면 모두 보인다.
- 처음에는 큐가 있고 `~/<큐 이름>` 폴더가 있는 것을 프로젝트로 넣는다.
- 다른 Rex 세션이나 기기의 pi(`↗`)는 데려올 수 없다. Enter 로 그 창에 간다.
- 창이 130칸보다 좁으면 작업 칸을 만들지 않는다. 부른 창에 다른 블록이 있으면 새 창에서 연다.

| 칸 | 재료 |
|---|---|
| 세션 | `rexboard watch --json` |
| 작업 | `q ls --json`. 이 기기는 5초, `rex hosts` 의 기기는 30초마다 읽는다. 읽기만 한다 |

작업 칸은 큐 상태를 이렇게 옮긴다: `inbox` 는 For review, 일꾼이 도는 카드는 In progress, 남은 `todo` 는 Queued, `done` 은 Done.

상태는 `~/.local/state/deck/` 에 둔다. `DECK_HOME` 으로 바꾼다.

시험: `node --test tools/deck/test_deck.mjs`
