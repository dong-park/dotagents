// 시험: node --test tools/deck/test_deck.mjs. 진짜 rex·q·rexboard·bot 은 부르지 않는다.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Sessions, Tasks } from "./panels.mjs";
import { Stage } from "./stage.mjs";
import { markdown, cols, clean } from "./text.mjs";
import { cardsOf, columnOf, paneOf, chiefId, chiefArgv, queuesOfDir, liveChiefs, seedProjects, run } from "./sources.mjs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "deck-test-"));
const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, "");
const screen = (p) => p.frame().rows.map(strip).join("\n");
const press = (p, ...names) => names.forEach((n) => p.key(n.length === 1 ? { name: n, text: n } : { name: n }));
const type = (p, text) => press(p, ...text);

// Rex 흉내: 세션마다 창, 창마다 블록 이름의 순서 있는 목록이다.
function fakeRex(sessions) {
  let n = 0;
  const find = (s, b) => Object.entries(sessions[s]).find(([, l]) => l.includes(b));
  const drop = (s, b) => { const [w, l] = find(s, b); l.splice(l.indexOf(b), 1); if (!l.length) delete sessions[s][w]; };
  const focused = [], sizes = {}, borders = [];
  return { sessions, focused, sizes, borders, drop,
    run(cmd, ...a) {
      if (cmd === "block") { if (a[0] === "close") { drop("main", a.at(-1)); return {}; } return { columns: sizes[a[a.indexOf("-b") + 1]] ?? 0 }; }
      if (cmd === "ls") return { sessions: Object.keys(sessions).map((s) => ({ session_id: s })) };
      const s = a[a.indexOf("-s") + 1], b = `new${++n}`;
      if (cmd === "split") { const [, l] = find(s, a[a.indexOf("-b") + 1]); l.splice(l.indexOf(a[a.indexOf("-b") + 1]) + 1, 0, b); }
      else sessions[s][`w-${b}`] = [b];
      return { block_ids: [b] };
    },
    api(s, method, p = {}) {
      if (method === "session.view") return Object.keys(sessions[s]).length ? { windows: Object.entries(sessions[s]).map(([window_id, l]) => ({ window_id, layers: [{ blocks: l.map((block_id) => ({ block_id })) }] })) } : {};
      if (method === "session.swap_blocks") { const [, x] = find(s, p.block_id), [, y] = find(s, p.other_block_id), i = x.indexOf(p.block_id), j = y.indexOf(p.other_block_id); x[i] = p.other_block_id; y[j] = p.block_id; }
      if (method === "session.move_block") { drop(s, p.block_id); const [, l] = find(s, p.anchor_block_id); l.splice(l.indexOf(p.anchor_block_id) + (p.side === "before" ? 0 : 1), 0, p.block_id); }
      if (method === "session.resize_pane") borders.push([p.before_block_id, p.after_block_id, Math.round(p.ratio * 100)]);
      if (method === "session.focus_block") focused.push(p.block_id);
      if (method === "session.transfer_window") { sessions[p.to_session_id][p.window_id] = sessions[s][p.window_id]; delete sessions[s][p.window_id]; }
    } };
}
const stageOf = (extra = {}, cols = 200) => {
  const r = fakeRex({ empty: {}, main: { home: ["L"], wa: ["A"], wb: ["ed", "B"], ...extra }, other: { wc: ["C"] } });
  const s = new Stage({ left: "L", api: r.api, run: r.run });
  s.locate(); s.open(cols, (m) => [m]);
  return { r, s, w: r.sessions.main };
};

test("가운데에 연 pi 는 다른 것을 열거나 끄면 원래 창 자리로 돌아간다", () => {
  const { r, s, w } = stageOf();
  assert.equal(s.session, "main");
  assert.deepEqual(w.home, ["L", s.blank, s.right]);
  assert.equal(s.show("A"), true);
  assert.deepEqual([w.home, w.wa], [["L", "A", s.right], [s.blank]]);
  s.show("B");
  assert.deepEqual([w.home, w.wa, w.wb], [["L", "B", s.right], ["A"], ["ed", s.blank]]);
  s.show("B");
  assert.deepEqual(r.focused, ["A", "B", "B"]);
  s.swap(s.mid, s.blank);
  assert.deepEqual([w.home, w.wa, w.wb], [["L", s.blank, s.right], ["A"], ["ed", "B"]]);
});

test("가운데 pi 가 끝나면 빈칸이 돌아오고 다음 것을 열 수 있다", () => {
  const { r, s, w } = stageOf();
  s.show("A"); r.drop("main", "A");
  s.sync();
  assert.deepEqual([w.home, w.wa], [["L", s.blank, s.right], undefined]);
  r.drop("main", s.blank);
  s.show("B");
  assert.deepEqual([w.home, w.wb], [["L", "B", s.right], ["ed", s.blank]]);
});

test("자기 칸과 다른 Rex 세션의 블록은 데려오지 않는다. 새로 띄운 것은 데려온다", () => {
  const { s, w } = stageOf();
  for (const b of ["C", "L", s.right]) assert.equal(s.show(b), false);
  assert.deepEqual(w.home, ["L", s.blank, s.right]);
  const b = s.launch("/x");
  s.show(b);
  assert.deepEqual(w.home, ["L", b, s.right]);
});

test("좁은 창에는 작업 칸을 만들지 않는다", () => { const { s, w } = stageOf({}, 100); assert.equal(s.right, null); assert.deepEqual(w.home, ["L", s.blank]); });

test("80칸으로 뜬 창이 넓어지면 작업 칸이 생기고, 폭이 그대로면 경계를 건드리지 않는다", () => {
  const { r, s, w } = stageOf({}, 80);
  s.show("A");
  Object.assign(r.sizes, { L: 74, A: 155 }); s.fit();
  assert.deepEqual(w.home, ["L", "A", s.right]);
  assert.deepEqual(r.borders, [["L", "A", 14]]);
  Object.assign(r.sizes, { L: 60, A: 120, [s.right]: 48 }); s.fit();
  assert.equal(r.borders.length, 1);
  Object.assign(r.sizes, { L: 30, A: 50, [s.right]: 20 }); s.fit();
  assert.deepEqual(w.home, ["L", "A"]);
});

test("사용자가 닫은 작업 칸은 폭이 바뀌어도 되살리지 않는다", () => {
  const { r, s, w } = stageOf();
  r.drop("main", s.right); Object.assign(r.sizes, { L: 60, [s.blank]: 200 }); s.fit();
  assert.deepEqual(w.home, ["L", s.blank]);
});

const pane = (o) => ({ type: "pane", key: `local/${o.block}`, project: "가", title: o.block, state: "idle", at: 0, host: "local", rex: "main", ...o });

test("프로젝트 줄이 치프이고, 같은 프로젝트의 pi 는 그 아래, 나머지는 뒤에 온다", () => {
  const opened = [], made = [], store = path.join(tmp, "s.json");
  const p = new Sessions({ store, seed: () => ["/h/가", "/h/나"], open: (it) => opened.push(it.key), create: (d) => made.push(d) });
  p.rex = "main"; p.chiefs.set("/h/가", "X");
  p.panes = [pane({ block: "딸린것" }), pane({ block: "남", project: "다", rex: "other" }), pane({ block: "X", title: "치프가 하는 말", state: "working" })];
  assert.match(screen(p), /프로젝트\s+▶ 가[\s\S]*  ○ 딸린것[\s\S]*· 나[\s\S]*다\s+○ 남\s+↗/);
  assert.doesNotMatch(screen(p), /치프가 하는 말/);
  press(p, "g", "enter", "j", "n", "j", "enter");
  assert.deepEqual([opened, made], [["chief:/h/가", "chief:/h/나"], ["/h/가"]]);
  press(p, "K");
  assert.deepEqual(new Sessions({ store }).projects, ["/h/나", "/h/가"]);
  press(p, "ㅌ");
  assert.deepEqual(new Sessions({ store, seed: () => ["쓰지 않음"] }).projects, ["/h/가"]);
});

test("프로젝트 넣기: 폴더를 걸러 고르면 치프를 연다. Esc 는 아무것도 하지 않는다", () => {
  const opened = [], p = new Sessions({ dirs: () => ["/a/one", "/a/two"], open: (it) => opened.push(it.dir) });
  press(p, "a"); type(p, "two"); press(p, "enter");
  press(p, "a"); type(p, tmp); press(p, "enter");
  press(p, "a"); type(p, "없는것"); assert.match(screen(p), /맞는 폴더가 없다/); press(p, "enter", "esc");
  assert.deepEqual(opened, ["/a/two", tmp]);
  assert.deepEqual(p.projects, ["/a/two", tmp]);
});

test("프로젝트의 큐는 폴더·원격·서브모듈 이름이고, 작업 칸은 그 큐만 보인다", () => {
  const dir = path.join(tmp, "mono");
  fs.mkdirSync(path.join(dir, ".git"), { recursive: true });
  fs.writeFileSync(path.join(dir, ".git/config"), "[remote \"origin\"]\n\turl = git@github.com:o/root.git\n");
  fs.writeFileSync(path.join(dir, ".gitmodules"), "[submodule \"api\"]\n\turl = https://github.com/o/my_api\n");
  assert.deepEqual(queuesOfDir(dir), ["mono", "root", "my_api"]);
  const p = new Tasks({ width: 46, height: 30 });
  p.cards.set("local", cardsOf({ queues: [{ items: [{ queue: "my_api", id: "1", state: "inbox", title: "내 것" }, { queue: "x", id: "2", state: "inbox", title: "남의 것" }] }] }, "local"));
  assert.match(screen(p), /남의 것/);
  p.focus({ dir, name: "mono", queues: queuesOfDir(dir) });
  assert.match(screen(p), /작업 mono[\s\S]*내 것/); assert.doesNotMatch(screen(p), /남의 것/);
  press(p, "a"); assert.match(screen(p), /모든 프로젝트[\s\S]*남의 것/);
});

test("치프는 프로젝트마다 늘 같은 대화이고, 떠 있으면 그 블록을 찾는다", () => {
  const argv = chiefArgv("/h/my-repo");
  assert.deepEqual(argv.slice(0, 3), ["pi", "--session-id", "chief-my-repo"]);
  assert.match(argv.at(-1), /--focus my-repo /);
  assert.match(chiefId("/h/두다"), /^chief-[0-9a-f]+$/);
  const st = path.join(tmp, "status"); fs.mkdirSync(st);
  const put = (b, pid, id) => fs.writeFileSync(path.join(st, `block:${b}.json`), JSON.stringify({ pid, session: `/s/2026_${id}.jsonl` }));
  put("a", process.pid, "chief-my-repo"); put("b", 99999999, "chief-dead"); put("c", process.pid, "01a2-uuid");
  assert.deepEqual([...liveChiefs(st)], [["chief-my-repo", "block:a"]]);
  const q = path.join(tmp, "q"); for (const d of ["q/mono", "q/ghost", "q/.run"]) fs.mkdirSync(path.join(tmp, d), { recursive: true });
  assert.deepEqual(seedProjects(q, tmp), [path.join(tmp, "mono")]);
});

test("큐 상태가 네 칸으로 나뉜다", () => {
  assert.deepEqual([{ state: "inbox" }, { state: "inbox", talking: true }, { state: "todo", running: {} }, { state: "todo" }, { state: "done", talking: true }].map(columnOf), ["review", "progress", "progress", "queued", "done"]);
});

test("작업 칸: 접기, 찾기, 카드 읽기, 마우스", async () => {
  const p = new Tasks({ width: 46, height: 30, read: async (c) => `# ${c.title}\n\n${"줄\n\n".repeat(50)}끝줄` });
  p.cards.set("local", cardsOf({ queues: [{ items: [{ queue: "r", id: "1", state: "inbox", title: "검토할 것", kind: "question", note: { text: "봇 말" } }, { queue: "r", id: "2", state: "done", title: "끝난 것" }] }] }, "local"));
  assert.match(screen(p), /For review 1[\s\S]*검토할 것[\s\S]*질문 · r\/1/);
  assert.doesNotMatch(screen(p), /끝난 것/);
  const done = () => screen(p).split("\n").findIndex((l) => l.includes("Done")) + 1;
  p.key({ name: "mouse", btn: 0, press: true, col: 5, row: done() }); assert.match(screen(p), /끝난 것/);
  press(p, "/"); type(p, "검토"); assert.doesNotMatch(screen(p), /끝난 것/);
  press(p, "enter", "enter"); await new Promise((r) => setTimeout(r, 5));
  assert.match(screen(p), /‹ r\/1/); press(p, "G"); assert.match(screen(p), /끝줄[\s\S]*봇 말/);
  press(p, "esc"); assert.match(screen(p), /For review/);
});

test("모든 줄이 어느 폭에서도 칸을 넘지 않는다", () => {
  const long = "아주 긴 한글 제목이 두 줄을 넘어가면 ✅ 잘려야 한다 ".repeat(4);
  for (const width of [12, 26, 46, 120]) {
    const s = new Sessions({ width, height: 12 }), t = new Tasks({ width, height: 12 });
    s.projects = [`/h/${long}`]; s.panes = Array.from({ length: 20 }, (_, i) => pane({ block: `b${i}`, title: long, project: long }));
    t.cards.set("local", [{ type: "card", key: "a", ref: "r/1", host: "local", column: "review", title: long, at: Date.now() }]);
    t.trouble.set("far", long); s.trouble = long;
    for (const p of [s, t]) { const { rows } = p.frame(); assert.equal(rows.length, 12); for (const r of rows) assert.equal(cols(strip(r)), width); }
  }
});

test("열린 창 제목에서 프로젝트와 할 일을 가른다", () => {
  const f = (title) => { const p = paneOf({ key: "h/b", block_id: "b", session_id: "s", host: "h", title, state: "blocked", updated_at: "2026-01-01T00:00:00Z" }); return [p.project, p.title, p.state]; };
  assert.deepEqual(f("▶ repo/main · 할 일 · 둘째"), ["repo", "할 일 · 둘째", "ask"]);
  assert.deepEqual(f("π - tmp"), ["tmp", "새 대화", "ask"]);
});

test("명령을 부를 때 stdin 을 닫고, 없는 명령도 까닭으로 돌려준다", async () => {
  assert.deepEqual(await run("cat", [], 3000), { ok: true, out: "", why: "" });
  assert.match((await run(path.join(tmp, "없는-명령"), [])).why, /ENOENT/);
});

test("마크다운은 폭을 지키고 제어 문자를 뗀다", () => {
  const src = `# 제목\n긴 글 \`code\` **굵게** ${"한글 낱말 ".repeat(20)}\n\n- 하나\n  - 둘\n\n| 이름 | 값 |\n|---|---|\n| 가 | ${"길다 ".repeat(30)}|\n\n\`\`\`js\n${"x".repeat(200)}\n\`\`\`\n`;
  for (const w of [20, 60, 100]) for (const l of markdown(src, w)) assert.ok(cols(l) <= w, `${w}: ${l}`);
  assert.equal(clean("a\x1b[31mb\x1b]0;t\x07c\x00\x9b"), "abc");
});
