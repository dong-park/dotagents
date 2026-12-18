// 장면 값. q ls --json --watch 가 내는 카드 항목 꼴이다(일꾼 상태 live·exited·now·waiting_on 포함).
// 장면 1: 주인 스크린샷(2026-12-01 10:14:10) 때의 카드. 290 카드 파일·.run 기록과 스크린샷에서 되돌렸다.
// 장면 2·3: 예시. 주인이 할 일이 다른 경우를 보이려고 지은 값이다.
const K = (s) => Date.parse(`${s}+09:00`);
const MAC = "someuserui-MacBookPro-2", DP = "homeserv";
const item = (o) => ({ kind: null, top: null, at: null, mtime: 0, summary: "", pr: null, repo: null, due: null, questions: [], result_hash: null, evidence: null, check: null,
  live: false, running: false, talking: false, role: null, now: null, since: null, plan: null, exited: null, waiting_on: [], file: `/x/${o.id}.md`, ...o });
const agents = (n, extra = []) => [...Array.from({ length: n }, (_, i) => ({ address: `${MAC}/t${i}`, name: `pi ${i}`, status: i < 3 ? "working" : "done" })), ...extra];
const PR = (n) => `https://github.com/acmeshop-corp/shopping-cs/pull/${n}`;
// 머리 줄은 판 폭(68칸)만큼만 보인다. 오른쪽 판으로 이어지는 뒤는 자른다.
const header = (hms, rest) => [[`관제판 ${hms}`, "1"], [" ", ""], ["●", "32"], [` ${MAC} 실시간 `, ""], ...rest];

export const SCENES = [
  {
    // 장면 1 · 2026-12-01 10:14:10 · 스크린샷과 같은 카드
    at: "2026-12-01T10:14:10+09:00", self: MAC, W: 68, H: 25, window: 163,
    header: header("10:14:10", [["●", "32"], [" homeserv 8초 전 ", ""], ["○", "31"], [" ma", ""]]),
    read: [
      { machine: MAC, snap: { cap: 3, queues: [
        { name: "dotagents", inbox: 0, items: [item({ state: "todo", id: "080", title: "관제판 오른쪽 판이 읽기 쉬워진다", mtime: K("2026-12-01T10:05:00"), due: "2026-12-01T09:00:00.000Z",
          live: true, running: true, role: "work", since: K("2026-12-01T10:12:00"), now: { at: K("2026-12-01T10:13:40"), text: "ls; for f in $(ls -t */done/*.md */inbox/*.md 2>/dev/null | head -5); do echo $f; done" } })] },
        { name: "shopping-cs", inbox: 1, items: [item({ state: "inbox", id: "290", title: "고객 아바타가 회원 등급 그림이 된다", top: "답", at: K("2026-12-01T09:57:00"), mtime: K("2026-12-01T09:57:10"),
          summary: "추천대로 가자", pr: PR(176), repo: "acmeshop-corp/shopping-cs", due: "2026-12-01T09:00:00.000Z", result_hash: "2cc296701fc924d6", evidence: "ok",
          check: { verdict: "미검증", hash: "9d1f0a77c3b2e410", head: "e84ef45a529636447e84c0483489535f26314de4" },
          exited: { terminal: "t1wg", at: K("2026-12-01T09:58:20"), code: 0, signal: null, last: "로컬 MySQL이 아직 꺼져 있어 테스트 DB cs_parity_1_c097bf71은 지우지 못했다" } })] },
      ] } },
      { machine: DP, snap: { cap: 3, queues: [] } },
    ],
    heads: { [PR(176)]: "e84ef45a529636447e84c0483489535f26314de4" },
    agents: agents(10),
  },
  {
    // 장면 2 · 예시 · 질문 · 에이전트 질문 · 머지할 PR · 일꾼 차례가 함께 있을 때
    at: "2026-12-01T11:30:00+09:00", self: MAC, W: 68, H: 25, window: 163,
    header: header("11:30:00", [["●", "32"], [" homeserv 12초 전", ""]]),
    read: [
      { machine: MAC, snap: { cap: 3, queues: [
        { name: "shopping-cs", inbox: 1, items: [item({ state: "inbox", id: "130", title: "cs-test 매일 채널톡 실패를 슬랙에 알린다", kind: "result", top: "결과", at: K("2026-12-01T10:40:00"),
          summary: "cs-test 매일 채널톡 백업이 실패하면 슬랙 #cs-alert 에 알린다", pr: PR(169), result_hash: "aa01", evidence: "ok",
          check: { verdict: "확인함", hash: "aa01", head: "c0ffee1" } })] },
      ] } },
      { machine: DP, snap: { cap: 3, queues: [
        { name: "shopping-cs", inbox: 2, items: [
          item({ state: "inbox", id: "140", title: "채널톡 백업이 멈춘 자리를 남기고 이어 받는다", kind: "question", top: "질문", at: K("2026-12-01T09:20:00"),
            summary: "이 제안을 진행할까? 진행하면 이 파일을 스펙으로 삼아 일한다.",
            questions: [{ label: "진행", prompt: "이 제안을 진행할까? 진행하면 이 파일을 스펙으로 삼아 일한다.", options: [{ key: "A", label: "진행한다 · 할 일로 보낸다" }, { key: "B", label: "하지 않는다 · 끝으로 보낸다", end: true }] }] }),
          item({ state: "inbox", id: "270", title: "cs-test에서 상담원 메모가 저장된다", top: "답", at: K("2026-12-01T11:22:00"), summary: "B로 가자", result_hash: "bb02", evidence: "ok",
            live: true, talking: true, role: "talk", since: K("2026-12-01T11:24:00"), now: { at: K("2026-12-01T11:29:00"), text: "gh run view 4636431 --log-failed" } }),
        ] },
      ] } },
    ],
    heads: { [PR(169)]: "c0ffee1" },
    agents: agents(6, [{ address: `${MAC}/t1z3`, name: "pi · acmeshop-monorepo", status: "blocked", cwd: "/Users/someuser/acmeshop-monorepo" }]),
  },
  {
    // 장면 3 · 예시 · 일꾼이 오류로 멈추고 마감이 지났을 때
    at: "2026-12-02T19:10:00+09:00", self: MAC, W: 68, H: 25, window: 163,
    header: header("19:10:00", [["●", "32"], [" homeserv 5초 전", ""]]),
    read: [
      { machine: MAC, snap: { cap: 3, queues: [
        { name: "dotagents", inbox: 0, items: [
          item({ state: "todo", id: "080", title: "관제판 오른쪽 판이 읽기 쉬워진다", mtime: K("2026-12-02T18:20:00"), due: "2026-12-02T09:00:00.000Z",
            live: true, running: true, role: "work", since: K("2026-12-02T18:30:00"), now: { at: K("2026-12-02T19:09:00"), text: "node --test tools/q/test_q.mjs" } }),
          item({ state: "todo", id: "100", title: "q watch 가 꺼진 일꾼의 종료 까닭을 적는다", mtime: K("2026-12-02T18:40:00"),
            exited: { terminal: "t2ab", at: K("2026-12-02T19:02:00"), code: 1, signal: null, last: "Error: ENOENT: no such file or directory, open 'tools/q/x.mjs'" } }),
        ] },
        { name: "shopping-cs", inbox: 1, items: [item({ state: "inbox", id: "310", title: "상담 목록에서 등급 칩을 누르면 거른다", top: "답", at: K("2026-12-02T18:50:00"),
          summary: "1260px 캡처도 다시 찍어 줘", pr: PR(180), result_hash: "cc03", evidence: "ok",
          exited: { terminal: "t2cd", at: K("2026-12-02T18:55:00"), code: 1, signal: null, last: "pi: 529 overloaded_error · 다시 시도하세요" } })] },
      ] } },
      { machine: DP, snap: { cap: 3, queues: [] } },
    ],
    heads: {},
    agents: agents(5),
  },
];
