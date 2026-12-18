// 관제판 한 목록 시안(analysis/asis-tobe/2026-12-01-watch-one-list/board/scenes.mjs)의 장면 값을 그대로 옮겼다.
// 바꾼 것: 카드마다 short(요약 일꾼이 지은 짧은 이름)를 시안의 SHORT 로 채운다. 대화가 없는 카드의 purpose(스펙 「목적」)는 SPEC 이다.
// 장면 값. q ls --json --watch 의 카드 항목 꼴이다.
// 장면 1: 주인 스크린샷 때(2026-12-01 11:31:45). 11:36 에 읽은 q ls --json --watch·hc ls 값을 스크린샷 글자에 맞춰 되돌렸다.
//   지은 값: 310 계획 노드 상태(5/8·N6 진행만 맞췄다), 320 계획 노드 상태(0/9·N4 진행만 맞췄다), 에이전트 오류 두 칸의 cwd 끝,
//           「지금:」 줄의 잘린 뒤, 100 대화의 도구 수.
// 장면 2: 11:36:43 에 실제로 읽은 값이다(q watch --once --json · q ls --json --watch · q chat). 그 뒤에 온 블록은 뺐다.
// short: 목록에 쓸 짧은 이름. 지금 q 에는 없는 값이다. 시안이 지었다(정할 것 3).
const K = (s) => Date.parse(`${s}+09:00`);
const MAC = "someuserui-MacBookPro-2";
const item = (o) => ({ kind: null, top: null, at: null, mtime: 0, summary: "", pr: null, repo: null, due: null, questions: [], result_hash: null, evidence: null, check: null,
  live: false, running: false, talking: false, role: null, now: null, since: null, plan: null, exited: null, waiting_on: [], file: `/x/${o.id}.md`, ...o });
const plan = (title, sts) => ({ v: 1, title, nodes: sts.map(([id, st, name]) => ({ id, st, name: name ?? id })) });
const ING = "/Users/someuser/ingredient-expand/followup614";
const working = (n, done) => [...Array.from({ length: n }, (_, i) => ({ address: `t1w${i}`, name: `pi ${i}`, status: "working" })),
  ...Array.from({ length: done }, (_, i) => ({ address: `t1d${i}`, name: `pi d${i}`, status: "done" }))];
const PR = (n) => `https://github.com/acmeshop-corp/shopping-cs/pull/${n}`;
const DUE14 = "2026-12-01T05:00:00.000Z", DUE18 = "2026-12-01T09:00:00.000Z", DUE2 = "2026-12-02T09:00:00.000Z";

const done = [
  item({ state: "done", id: "090", title: "관제판 왼쪽 판에 주인이 할 일이 보인다", mtime: K("2026-12-01T11:30:00") }),
  item({ state: "done", id: "080", title: "관제판 오른쪽 판이 읽기 쉬워진다", mtime: K("2026-12-01T10:46:00") }),
];
const SPEC100 = "결정을 기록하지 않아 같은 질문을 다시 조사한다. 11-23에는 25분 동안 세 세션이 같은 OpenRouter 질문을 조사했다. 카드를 확인할 때 결정이 남으면 다음 세션이 그 결정을 먼저 본다.";

export const SHORT = {
  "dotagents/100": "결정 기록 남기기", "dotagents/110": "일꾼·나에게 10장", "shopping-cs/310": "main 머지 → cs-test 배포",
  "shopping-cs/320": "어드민 새 창 바로가기", "shopping-cs/330": "추가 정보 탭", "shopping-cs/340": "#136·#141 main 반영",
  "dotagents/090": "관제판 왼쪽 판 할 일", "dotagents/080": "관제판 오른쪽 판 읽기",
};
// 할 일 카드에 아직 대화가 없을 때 첫 「나」 말로 보일 스펙 「## 목적」 첫 문장들.
export const SPEC = { "dotagents/100": SPEC100 };

export const SCENES = [
  {
    at: "2026-12-01T11:31:45+09:00", self: MAC, W: 140, H: 46, chat: ["dotagents|100", "100@1"], homeserv: "5초 전",
    pane: 1, sel: "dotagents/100",
    read: [{ machine: MAC, snap: { cap: 3, queues: [
      { name: "dotagents", inbox: 0, items: [
        item({ state: "todo", id: "100", title: "카드를 확인하면 결정이 decisions/에 남는다", due: DUE14, live: true, running: true, role: "work", since: 1796091178526,
          now: { at: K("2026-12-01T11:28:00"), text: 'SPEC="/Users/someuser/.queue/dotagents/inbox/100-카드를-확인하면-결정이-decisions-에-남는다.md"' },
          plan: plan("결정 기록 q ok → decisions", [["N1", "PASS"], ["N2", "PASS"], ["N3", "PASS"], ["N4", "PASS"], ["N5", "PASS"], ["N6", "PASS"], ["N7", "PASS"], ["N8", "PASS"], ["N9", "PASS"], ["N10", "WORKING"], ["N11", "TODO"]]) }),
        item({ state: "todo", id: "110", title: "큐마다 일꾼 10개, 「나에게」 10장까지 받는다", due: DUE18, live: true, running: true, role: "work", since: K("2026-12-01T11:30:03"),
          now: { at: K("2026-12-01T11:31:20"), text: "sed -n 1420,1460p tools/q/test_q.mjs; sed -n 1,40p tools/q/worker.md" } }),
        ...done,
      ] },
      { name: "shopping-cs", inbox: 0, items: [
        item({ state: "todo", id: "310", title: "main에 머지하면 cs-test에 바로 배포된다", due: DUE18, live: true, running: true, role: "work", since: K("2026-12-01T11:06:00"),
          now: { at: K("2026-12-01T11:31:10"), text: "cp /Users/someuser/.herdr/worktrees/shopping-cs/main-sync/.github/workflows/sync.yml /tmp/" },
          plan: plan("310 main → cs-test", [["N1", "PASS"], ["N2", "PASS"], ["N3", "PASS"], ["N4", "PASS"], ["N5", "TODO"], ["N6", "WORKING"], ["N7", "TODO"], ["N8", "PASS"]]) }),
        item({ state: "todo", id: "320", title: "상담 화면에서 어드민 회원·주문을 새 창으로 연다", due: DUE18, live: true, running: true, role: "work", since: 1796091600561,
          now: { at: K("2026-12-01T11:31:05"), text: "mkdir -p ~/.queue/shopping-cs/captures/320 && node tools/parity/shot.mjs" },
          plan: plan("320 어드민 새 창 바로가기", [["N4", "WORKING"], ["N1", "UNVERIFIED"], ["N2", "UNVERIFIED"], ["N3", "TODO"], ["N6", "TODO"], ["N7", "TODO"], ["N5", "TODO"], ["N8", "TODO"], ["N9", "TODO"]]) }),
        item({ state: "todo", id: "330", title: "오른쪽 판 「추가 정보」 탭에 고객별 정보를 적는다", due: DUE2, live: true, running: true, role: "work", since: 1796091600623,
          now: { at: K("2026-12-01T11:31:30"), text: "python3 - <<'EOF'" },
          plan: plan("330 추가 정보 탭", Array.from({ length: 13 }, (_, i) => [`N${i + 1}`, "TODO"])) }),
      ] },
    ] } }, { machine: "homeserv", snap: { cap: 3, queues: [] } }],
    heads: {},
    agents: [...working(7, 5), { address: "t1yj", name: "ing614-rffffb002", status: "error", cwd: ING }, { address: "t1yn", name: "ing614-rffb018", status: "error", cwd: ING }],
  },
  {
    at: "2026-12-01T11:36:43.090+09:00", self: MAC, W: 140, H: 46, chat: ["shopping-cs|340", "340@2"], homeserv: "9초 전",
    pane: 0, sel: "shopping-cs/340",
    read: [{ machine: MAC, snap: { cap: 3, queues: [
      { name: "dotagents", inbox: 0, items: [
        item({ state: "todo", id: "100", title: "카드를 확인하면 결정이 decisions/에 남는다", due: DUE14, live: true, running: true, role: "work", since: 1796091178526,
          now: { at: 1796092598516, text: "git push -q -u origin HEAD 2>&1 | tail -2; cd /Users/someuser/.herdr/…" },
          plan: plan("결정 기록 q ok → decisions", [["N1", "PASS"], ["N2", "PASS"], ["N3", "PASS"], ["N4", "PASS"], ["N5", "PASS"], ["N6", "PASS"], ["N7", "PASS"], ["N8", "PASS"], ["N9", "PASS"], ["N10", "FAIL"], ["N11", "WORKING"]]) }),
        item({ state: "todo", id: "110", title: "큐마다 일꾼 10개, 「나에게」 10장까지 받는다", due: DUE18, live: true, running: true, role: "work", since: 1796092203152,
          now: { at: 1796092505178, text: "node --test tools/q/test_q.mjs > /tmp/q110-test.txt 2>&1; echo exit=$…" },
          plan: plan("q 일꾼·나에게 10", [["N1", "WORKING"], ...Array.from({ length: 8 }, (_, i) => [`N${i + 2}`, "TODO"])]) }),
        ...done,
      ] },
      { name: "shopping-cs", inbox: 2, items: [
        item({ state: "inbox", id: "310", title: "main에 머지하면 cs-test에 바로 배포된다", kind: "result", top: "결과", at: 1796092500000, due: DUE18, pr: PR(177),
          summary: "main 병합마다 GitHub Actions가 main을 test에 합쳐 push하고 cs-test 배포를 부른다", result_hash: "276f207ac9566a73", evidence: "ok",
          check: { verdict: "확인함", hash: "276f207ac9566a73", head: "f5052af96f6be3ea0ca44b52a21099de6da81233" } }),
        item({ state: "inbox", id: "340", title: "test 에만 있는 #136·#141 이 main 에도 들어간다", kind: "question", top: "질문", at: 1796092440000,
          summary: "### 진행 이 제안을 진행할까? 진행하면 이 파일을 스펙으로 삼아 일한다. - A: 진행한다 · 할 일로 보낸다",
          questions: [{ label: "진행", prompt: "이 제안을 진행할까? 진행하면 이 파일을 스펙으로 삼아 일한다.",
            options: [{ key: "A", label: "진행한다", desc: "할 일로 보낸다", end: false }, { key: "B", label: "하지 않는다", desc: "끝으로 보낸다", end: true }] }] }),
        item({ state: "todo", id: "320", title: "상담 화면에서 어드민 회원·주문을 새 창으로 연다", due: DUE18, live: true, running: true, role: "work", since: 1796091600561,
          now: { at: 1796092597560, text: "sed -n 80,131p tools/parity/lib/cdp.mjs; sed -n 100,131p tools/parity…" },
          plan: plan("320 어드민 새 창 바로가기", [["N4", "PASS"], ["N1", "PASS"], ["N2", "PASS"], ["N3", "PASS"], ["N6", "PASS"], ["N7", "PASS"], ["N5", "WORKING"], ["N8", "TODO"], ["N9", "TODO"]]) }),
        item({ state: "todo", id: "330", title: "오른쪽 판 「추가 정보」 탭에 고객별 정보를 적는다", due: DUE2, live: true, running: true, role: "work", since: 1796091600623,
          now: { at: 1796092598052, text: "cat src/shared/coming-soon/store.ts | head -30; sed -n 40,90p src/sha…" },
          plan: plan("330 추가 정보 탭", [["N1", "WORKING"], ["N2", "PASS"], ["N3", "PASS"], ["N4", "WORKING"], ["N5", "WORKING"], ["N6", "PASS"], ...Array.from({ length: 7 }, (_, i) => [`N${i + 7}`, "TODO"])]) }),
      ] },
    ] } }, { machine: "homeserv", snap: { cap: 3, queues: [] } }],
    heads: { [PR(177)]: "f5052af96f6be3ea0ca44b52a21099de6da81233" },
    agents: working(9, 5),
  },
];

// 요약 일꾼이 지은 짧은 이름을 카드 항목의 short 로 싣는다(q ls --json 의 short).
for (const sc of SCENES) for (const r of sc.read) for (const q of r.snap.queues) for (const it of q.items) {
  const short = SHORT[`${q.name}/${it.id}`];
  if (short) it.short = short;
}
