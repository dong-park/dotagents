# deck

왼쪽에 세션, 가운데에 pi 대화, 오른쪽에 q 작업을 놓은 터미널 화면이다. `sh tools/deck/install.sh` 뒤 `deck` 으로 연다.

| 칸 | 재료 |
|---|---|
| 세션 | `deck` 에서 연 대화와 `rexboard watch --json` 의 열린 창(`↗`) |
| 대화 | 대화마다 `pi --mode rpc` 하나. 말을 걸 때 띄운다 |
| 작업 | `q ls --json`. 이 기기는 5초, `rex hosts` 의 기기는 30초마다 읽는다 |

작업 칸은 큐 상태를 이렇게 옮긴다: `inbox` 는 For review, 일꾼이 도는 카드는 In progress, 남은 `todo` 는 Queued, `done` 은 Done.

- 열린 창은 읽기만 한다. 같은 세션에 pi 둘이 쓰지 않게 하려는 것이다. 말을 걸려면 Enter 로 그 창에 간다.
- 카드도 읽기만 한다. 답하기와 확인은 `q watch` 에서 한다.
- `deck` 을 끄면 그 안의 pi 도 꺼진다. 대화는 세션 파일에 남고, 다시 켜서 이어 간다.
- 상태는 `~/.local/state/deck/` 에 둔다. `DECK_HOME` 으로 바꾼다.
- 마우스를 받으므로 글을 긁으려면 터미널의 선택 보조키를 함께 누른다.

시험: `node --test tools/deck/test_deck.mjs`
