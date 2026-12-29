# deck

Rex 창 하나를 세션 목록 | pi | q 작업으로 짠다. `sh tools/deck/install.sh` 뒤 Rex 안에서 `deck` 으로 연다.

- 가운데는 진짜 pi 창이다. 왼쪽에서 고르면 `session.swap_blocks` 로 그 pi 를 원래 창에서 데려온다. 다른 것을 고르거나 `deck` 을 끄면 제자리로 간다.
- 빈 블록 하나가 데려온 pi 의 원래 자리를 지킨다. `stage.mjs` 에 있다.
- `deck` 을 꺼도 pi 는 계속 돈다.
- `~/agents/chief` 봇이 있으면 맨 위에 고정하고 처음에 가운데에 연다. 꺼져 있으면 하던 대화를 이어 띄운다.
- 다른 Rex 세션이나 기기의 pi(`↗`)는 데려올 수 없다. Enter 로 그 창에 간다.
- 창이 130칸보다 좁으면 작업 칸을 만들지 않는다. 부른 창에 다른 블록이 있으면 새 창에서 연다.

| 칸 | 재료 |
|---|---|
| 세션 | `rexboard watch --json` |
| 작업 | `q ls --json`. 이 기기는 5초, `rex hosts` 의 기기는 30초마다 읽는다. 읽기만 한다 |

작업 칸은 큐 상태를 이렇게 옮긴다: `inbox` 는 For review, 일꾼이 도는 카드는 In progress, 남은 `todo` 는 Queued, `done` 은 Done.

상태는 `~/.local/state/deck/` 에 둔다. `DECK_HOME` 으로 바꾼다.

시험: `node --test tools/deck/test_deck.mjs`
