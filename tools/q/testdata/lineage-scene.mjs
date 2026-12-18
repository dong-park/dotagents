// 관제판 줄기 묶음 시안(analysis/asis-tobe/2026-12-01-watch-lineage) 장면 1 의 카드 값. 2026-12-01 13:52:49 KST, 창 127칸 × 64줄이다.
// 카드 값은 시안 board/asis3.mjs(그때 카드 파일 블록과 .run 기록으로 되돌린 값) 그대로다. q ls --json --watch 의 카드 항목 꼴이다.
// 바꾼 것:
//   - 카드마다 prereq(선행 번호)·from(같은 큐 찾은 곳 번호)을 그때 카드 파일의 줄로 채웠다.
//     120 ← 100(찾은 곳), 150 ← 120(선행·찾은 곳), 160 ← 140(선행·찾은 곳), 170 ← 160(찾은 곳), 180 ← 150·160(찾은 곳), 340 ← shopping-cs/310(찾은 곳).
//   - 150 은 시안 TO-BE 처럼 dotagents/180 머지 뒤 모습이다: 답을 받고 선행 120 을 할 일에서 기다린다(회색 기다림).
// 대화는 lineage-chats.json(시안 board/chats.json, 6장의 q chat --json 을 13:52:49 까지 자른 것)이다.
const K = (s) => Date.parse(`2026-12-01T${s}+09:00`);
export const MAC = "someuserui-MacBookPro-2";
const item = (o) => ({ kind: null, top: null, at: null, mtime: 0, summary: "", pr: null, repo: null, due: null, questions: [], result_hash: null, evidence: null, check: null,
  live: false, running: false, talking: false, role: null, now: null, since: null, plan: null, exited: null, waiting_on: [], queued: 0, file: `/x/${o.id}.md`,
  prereq: [], from: [], ...o });
const AE = (n) => `https://github.com/dong-park/dotagents/pull/${n}`, ZC = (n) => `https://github.com/acmeshop-corp/shopping-cs/pull/${n}`;
const T120 = "끝으로 보낸 카드의 결정이 매핑 없는 큐에서도 소리 없이 빠지지 않는다";
export const LINEAGE_SCENE = {
  at: new Date(K("13:52:49")).toISOString(), self: MAC, window: 127, H: 64, ago: 3000,
  read: [
    { machine: MAC, snap: { cap: 10, queues: [
      { name: "dotagents", inbox: 4, items: [
        item({ state: "inbox", id: "120", title: T120, kind: "result", top: "결과", at: K("13:50:00"), pr: AE(90), repo: "dong-park/dotagents",
          summary: "#92 를 merge 해 맞췄고, 새 관제판과 Herdr 시험 창 모두에서 결정 경고가 보인다. 두 PR 다 MERGEABLE·CLEAN 이다", result_hash: "r120", evidence: "ok", from: ["100"] }),
        item({ state: "todo", id: "150", title: "같은 날 결정이 늦게 확인한 순서로 최근 작업에 보인다", repo: "dong-park/context", waiting_on: ["120"], prereq: ["120"], from: ["120"] }),
        item({ state: "inbox", id: "160", title: "bot 일꾼도 모델 한도에서 다음 모델로 이어 간다", top: "답", at: K("13:45:00"), repo: "dong-park/dotagents",
          summary: "덧붙임: 선행 140(PR #91)이 아직 머지되지 않았습니다.", prereq: ["140"], from: ["140"],
          exited: { terminal: "t21q", at: K("13:45:40"), code: 0, signal: null, last: "#91이 머지되어 「시작」이라고 말씀하시면, 그때 최신 main에서 `bot-worker` 역할과 완료 조건 ①②③으로 바로 시작하겠습니다." } }),
        item({ state: "inbox", id: "170", title: "제안 카드에 「진행」이라 답하면 할 일로 가서 선행 카드가 끝날 때까지 기다린다", kind: "result", top: "결과", at: K("13:51:00"),
          repo: "dong-park/dotagents", summary: "이 카드는 180 에 합쳤다. 코드는 건드리지 않았고 브랜치·PR 도 없다", result_hash: "r170", evidence: "ok", from: ["160"] }),
        item({ state: "inbox", id: "180", title: "선행 줄이 있는 질문 카드는 답해도 선행이 끝날 때까지 기다린다", top: "답", at: K("13:51:00"), repo: "dong-park/dotagents",
          summary: "완료 조건: A, 제안 답 범위: A", short: "선행 있는 카드 답은 기다린다", live: true, talking: true, role: "talk", since: K("13:51:20"),
          now: { at: K("13:52:30"), text: "sed -n 395,440p tools/q/q.mjs" }, from: ["150", "160"] }),
        item({ state: "done", id: "140", title: "모델이 한도에 걸리면 다음 모델로 이어 간다", pr: AE(91), mtime: K("13:50:30") }),
        item({ state: "done", id: "130", title: "관제판이 한 줄 목록과 대화 두 칸이 된다", pr: AE(92), mtime: K("13:40:10") }),
      ] },
      { name: "shopping-cs", inbox: 2, items: [
        item({ state: "inbox", id: "330", title: "오른쪽 판 「추가 정보」 탭에 고객별 정보를 적는다", top: "답", at: K("13:46:00"), pr: ZC(180), summary: "끝난거야?", result_hash: "a9fcb2845d8cdf1d", evidence: "ok",
          check: { verdict: "확인함", hash: "a9fcb2845d8cdf1d", head: "fdd7a03a91b893409e7d13fa9947478ef8eb76b0" } }),
        item({ state: "inbox", id: "340", title: "test 에만 있는 #136·#141 이 main 에도 들어간다", kind: "result", top: "결과", at: K("13:42:00"), pr: ZC(178),
          summary: "PR #178(#136·#141 → main) 머지 전 끝. head 508d1ec 에서 web 1676/1676·server 1019/1019 통과", result_hash: "fa61a4e18d90efdd", evidence: "ok", from: ["310"] }),
      ] },
    ] } },
    { machine: "homeserv", snap: { cap: 10, queues: [] } },
  ],
  agents: [{ address: "t21n", name: "ing614-rb064", status: "error", cwd: "/w/followup614" }, { address: "t21w", name: "ing614-rb066", status: "error", cwd: "/w/followup614" }],
  heads: { [ZC(180)]: "0000000000000000000000000000000000000000", [ZC(178)]: "508d1ec42219990ab08c091976fff108f361d21d", [AE(90)]: "d9f09a79ced78081727410e37720cf33272c44a3" },
};
