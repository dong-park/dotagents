# dotagents

내 에이전트 환경 전체다. 스킬, 지침, pi 확장, 터미널 도구, 설치 스크립트를 한 저장소에 둔다.
Claude Code, Codex, pi, Cursor, Grok, Gemini CLI가 같은 스킬과 지침을 읽는다.

## 설치

환경 전체를 깐다.

```sh
git clone https://github.com/dong-park/dotagents ~/dotagents
~/dotagents/install.sh
```

다시 돌리면 동기화한다. 설치 상태만 보려면 `~/dotagents/install.sh --doctor`를 쓴다.
지우려면 `~/dotagents/uninstall.sh`를 쓴다.

스킬만 받으려면 이 명령 하나면 된다.

```sh
npx skills add dong-park/dotagents -g
```

## 개인 설정

저장소에는 기기 이름이나 계정을 넣지 않는다. 필요하면 아래 자리에 둔다.

| 무엇 | 자리 | 없으면 |
|---|---|---|
| `term`이 보는 기기 목록 | `~/.config/dotagents/machines.txt` | 이 기기만 본다. 견본은 `tools/term/machines.example.txt` |
| 큐 주인 이름 | `Q_OWNER` | `git config user.name` |
| `bot` 보드 | `BOT_BOARD=<owner>/<번호>` | 보드 명령이 멈추고 알린다 |
| 모델 역할 | `~/.pi/agent/model-roles.json` | `pi/model-roles.json` |

## 구성

| 폴더 | 내용 |
|---|---|
| `skills/` | 스킬 14개. `npx skills add`도 이 폴더를 읽는다 |
| `global/AGENTS.md`, `rules/`, `output-styles/` | 전역 작업 원칙, 계획·검증 규칙, 문장 규칙 |
| `pi/` | pi 확장 18개, 테마, 설정 공통값, `pi-role` |
| `tools/` | `q`, `q2`, `term`, `bot` 같은 명령과 선택 도구 |
| `hooks/` | Claude Code 상태 줄, 서브에이전트 화법 |
| `scripts/` | 설치가 부르는 동기화 스크립트와 시험 |

### 스킬

| 이름 | 하는 일 |
|---|---|
| `android-login` | Android 에뮬레이터에 1Password 항목으로 로그인한다 |
| `asis-tobe` | 바뀐 화면을 전후 그림으로 비교해 보여준다 |
| `chief` | 큐와 관제판을 모아 지금 볼 것을 골라 준다 |
| `delegate` | 터미널 블록에 하위 에이전트를 띄워 일을 맡긴다 |
| `ios-sim` | iOS 시뮬레이터를 AXe로 조작하고 화면을 찍는다 |
| `queue` | 리포마다 스펙 큐에 일을 넣고 결과를 확인한다 |
| `remote-view` | 로컬 결과 파일을 Tailscale 기기에서 열 주소로 내준다 |
| `shorts` | 내용을 1~2분 세로 영상으로 만든다 |
| `skill-authoring` | 스킬을 만들고 고치는 기준이다 |
| `slack-post` | 이슈 폴더마다 글과 이미지를 슬랙 채널에 올린다 |
| `ticktick` | 틱틱 할 일을 브라우저로 읽고 고친다 |
| `voice` | 정해진 인격과 문장 규칙으로 글을 쓴다 |
| `work-board` | GitHub 보드에 주간 계획과 문서 항목을 쓴다 |
| `worktree` | `~/worktrees/` 아래에 git 워크트리를 만든다 |

### 명령

| 명령 | 하는 일 |
|---|---|
| `q` | 리포마다 스펙 큐를 두고 일꾼을 띄운다. `tools/q/install.sh`가 1분 타이머와 함께 건다 |
| `q2`, `q2d` | 여러 기기의 큐를 한 화면에서 본다. `q2d`는 상주 데몬이다 |
| `term` | 터미널 블록을 열고 읽는다. 뒤는 Rex다 |
| `bot` | 봇 폴더를 만들고 고친다. 기본 자리는 `~/agents/<id>`다 |

선택 설치: `--components lazygit`, `--components rex`.

### pi 확장

| 확장 | 하는 일 |
|---|---|
| `agent-status` | Rex 블록 안의 pi 상태를 파일에 남긴다. 큐 관제판과 `delegate`가 읽는다 |
| `auto-compact` | 컨텍스트가 기준을 넘으면 턴 끝에 압축한다 |
| `background` | 긴 명령을 뒤에서 돌리고 끝나면 알린다. pi-background 0.4.11 사본이다 (MIT) |
| `cc-transcript` | pi 대화 화면을 Claude Code처럼 블록 사이 한 줄로 보여 준다 |
| `compact-paste` | 붙인 이미지 경로와 긴 글을 짧게 보여 준다 |
| `hop-arrival` | pi-hop으로 다른 기기에서 넘어온 세션에 안내를 넣는다 |
| `linked-images` | 답에 링크로 적은 로컬 이미지를 답 아래에 띄운다 |
| `mermaid-view` | mermaid 블록을 그림으로 보여 준다 |
| `model-fallback` | 모델 한도에 걸리면 역할의 다음 모델로 잇는다 |
| `monitor-tui-only` | pi-cc-monitor 감시 도구를 대화창에서만 켠다 |
| `pi-sessions` | `bot`이 pi 대화 기록 파일을 찾게 한다 |
| `plan-graph` | 의존성 그래프 계획을 체크리스트로 그린다 |
| `provider-limits` | provider 사용 한도를 아래 줄에 띄운다 |
| `rich-answer` | 제목과 비교 카드를 그려 답을 읽기 좋게 보여 준다 |
| `task-title` | 터미널 탭 제목에 요청을 띄운다 |
| `taxi-horse` | 일하는 동안 입력창 위에 택시 미터기 말이 달린다 |
| `work-hint` | 일하는 동안 입력창 테두리에 띠가 돈다 |

## 요구 사항

- macOS 또는 Linux, `git`, `python3`
- Node.js 22.20 이상: `q`, `q2`, `term`, `bot`, pi 확장, `npx skills`
- 스킬마다 필요한 도구는 각 `SKILL.md`에 적혀 있다
- `delegate`와 `term`은 Rex 앱이 있어야 돈다
- `q` 일꾼은 `pi`, `gh`, `tmux`가 있어야 돈다

## 시험

```sh
node tools/q/run-tests.mjs
python3 -m unittest discover -s scripts
node --test pi/test_*.mjs
```

`mermaid-view` 시험 전에 `npm ci --prefix pi/extensions/mermaid-view`를 한 번 돌린다.

## 라이선스

MIT
