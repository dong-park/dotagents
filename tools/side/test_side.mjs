// 시험: node --test tools/side/test_side.mjs. 진짜 q·rex·pi 는 부르지 않는다.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { Panel } from "./panel.mjs";
import { cols } from "./text.mjs";
import { cardsOf, columnOf, digest, lead, projectOf, stepOf, workerOf, queueStamp } from "./sources.mjs";

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "side-test-")));
const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, "");
const tick = () => new Promise((r) => setTimeout(r, 5));
const card = (o) => ({ key: `local/a/${o.id}`, ref: `a/${o.id}`, host: "local", queue: "a", questions: [], picks: {}, prereq: [], note: "", summary: "", pr: null, session: `q-a-${o.id}`, at: 1, since: null, ...o });
const Q = (label, more = {}) => ({ label, prompt: `${label}?`, options: [{ key: "A", label: "한다" }, { key: "B", label: "안 한다", ...more }] });
function make(cards, io = {}) {
  const sent = [], urls = [], p = new Panel({ width: 54, height: 44, name: "시험", io: { text: async () => "", lead: () => "", send: async (c, act, text) => { sent.push([c.ref, act, text]); return { ok: true }; }, url: (u) => urls.push(u), ...io } });
  p.cards.set("local", cards.map(card));
  return Object.assign(p, { sent, urls });
}
const screen = (p) => p.frame().rows.map(strip).join("\n");
const press = (p, ...names) => names.forEach((n) => p.key(n.length === 1 ? { name: n, text: n } : { name: n }));
const type = (p, s) => [...s].forEach((ch) => p.key({ name: ch, text: ch }));

test("큐 상태가 네 칸으로 나뉘고 이 프로젝트의 큐만 남는다", () => {
  assert.deepEqual([{ state: "inbox" }, { state: "inbox", talking: true }, { state: "todo", running: true }, { state: "todo" }, { state: "done" }].map(columnOf), ["review", "progress", "progress", "queued", "done"]);
  const data = { queues: [{ name: "a", workers: [{ id: "1", since: 7 }], items: [{ id: "1", state: "todo", running: true, title: "가", pr: "javascript:x" }] }, { name: "b", items: [{ id: "2", state: "todo", title: "나" }] }] };
  const [only, ...rest] = cardsOf(data, "local", ["a"]);
  assert.deepEqual([only.title, only.since, only.pr, only.session, rest.length], ["가", 7, null, "q-a-1", 0]);
  assert.equal(cardsOf(data, "local", null).length, 2);
});

test("프로젝트의 큐 이름: 폴더, 원격, 서브모듈. 하위 폴더와 워크트리도 같다", () => {
  const dir = path.join(tmp, "mono"), git = (...a) => execFileSync("git", ["-C", dir, ...a], { stdio: "pipe" });
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  git("init", "-q"); git("remote", "add", "origin", "git@github.com:o/root.git");
  fs.writeFileSync(path.join(dir, ".gitmodules"), '[submodule "x"]\n\tpath = x\n\turl = https://github.com/o/my_api.git\n');
  git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "x"); git("worktree", "add", "-q", path.join(tmp, "feat-x"));
  assert.deepEqual(projectOf(path.join(dir, "src")), { name: "mono", queues: ["mono", "root", "my_api"] });
  assert.equal(projectOf(path.join(tmp, "feat-x")).name, "root");
  assert.ok(projectOf(path.join(tmp, "feat-x")).queues.includes("root"));
  assert.equal(projectOf(tmp).queues, null);
});

test("질문: 추천이 골라져 있고, 숫자·화살표로 바꾸고, 덧붙인 말과 함께 5초 뒤 한 번만 보낸다", async () => {
  const p = make([{ id: "1", column: "review", kind: "question", title: "질문 카드", questions: [Q("색")], picks: { 색: "B" } }]);
  press(p, "down", "enter"); await tick();
  assert.match(screen(p), /❯ 2\. 안 한다 추천/);
  press(p, "1"); assert.match(screen(p), /❯ 1\. 한다/);
  press(p, "tab"); type(p, "1번 q u"); press(p, "enter");
  assert.match(screen(p), /초 뒤 보냅니다 · u 되돌리기/);
  assert.equal(p.sent.length, 0);
  await p.flush(); await p.flush();
  assert.deepEqual(p.sent, [["a/1", "say", "- 색: A · 한다\n1번 q u"]]);
});

test("되돌리면 고른 것과 쓰던 말이 남는다", async () => {
  const p = make([{ id: "1", column: "review", kind: "question", title: "질문", questions: [Q("색")] }]);
  await p.openCard("local/a/1"); press(p, "2", "tab"); type(p, "쓰던 말"); press(p, "enter", "ㅕ"); await tick();
  assert.equal(p.pending, null);
  assert.match(screen(p), /❯ 2\. 안 한다[\s\S]*쓰던 말/);
  await new Promise((r) => setTimeout(r, 20)); assert.equal(p.sent.length, 0);
});

test("질문이 여럿이면 차례로 묻고, 끝내는 선택지는 ok 로 보낸다", async () => {
  const p = make([{ id: "1", column: "review", kind: "question", title: "둘", questions: [Q("하나"), Q("둘", { end: true })] }]);
  await p.openCard("local/a/1");
  assert.match(screen(p), /1\/2 하나\?/); press(p, "enter"); assert.match(screen(p), /2\/2 둘\?/);
  press(p, "esc"); assert.match(screen(p), /1\/2/); press(p, "enter", "2", "enter"); await p.flush();
  assert.deepEqual(p.sent, [["a/1", "ok", "- 하나: A · 한다\n- 둘: B · 안 한다"]]);
});

test("결과: 끝내기는 ok, 다시 맡기기는 글이 있어야 보낸다", async () => {
  const p = make([{ id: "1", column: "review", kind: "result", title: "결과" }]);
  await p.openCard("local/a/1"); press(p, "2", "enter"); assert.match(screen(p), /고칠 점을 적어 주세요/); assert.equal(p.pending, null);
  type(p, "여기 고쳐"); press(p, "enter"); await p.flush();
  await p.openCard("local/a/1"); press(p, "enter"); await p.flush();
  assert.deepEqual(p.sent, [["a/1", "say", "여기 고쳐"], ["a/1", "ok", ""]]);
});

test("보내지 못하면 쓰던 답을 다시 연다", async () => {
  const p = make([{ id: "1", column: "review", kind: "result", title: "결과" }], { send: async () => ({ ok: false, why: "끊김" }) });
  await p.openCard("local/a/1"); press(p, "2"); type(p, "살려"); press(p, "enter"); await p.flush(); await tick();
  assert.match(screen(p), /살려[\s\S]*보내지 못했습니다: 끊김/);
});

test("하는 중: 지금 하는 일이 보이고 말을 걸 수 있다. 할 일 카드에는 보내지 않는다", async () => {
  const worker = () => ({ now: "$ npm test", steps: [{ at: 0, text: "$ npm test" }], changed: [{ path: "a.ts", add: 3, del: 1 }] });
  const p = make([{ id: "1", column: "progress", title: "하는 일", since: Date.now() - 18e4 }, { id: "2", column: "queued", title: "기다림", prereq: ["1"] }], { worker });
  assert.match(screen(p), /▶ 3분째 · \$ npm test[\s\S]*1번이 끝나면 시작/);
  await p.openCard("local/a/1"); assert.match(screen(p), /지금[\s\S]*한 일 1[\s\S]*고친 파일 1\s+a\.ts +\+3 -1/);
  type(p, "빨리"); press(p, "enter"); await p.flush(); assert.deepEqual(p.sent, [["a/1", "say", "빨리"]]);
  await p.openCard("local/a/2"); type(p, "x"); press(p, "enter"); assert.equal(p.pending, null);
});

test("마우스: 카드를 열고, PR 만 누르면 PR 을 열고, 끝남을 펼친다", async () => {
  const p = make([{ id: "1", column: "review", kind: "result", title: "결과", pr: "https://github.com/o/r/pull/5" }, { id: "2", column: "done", title: "옛일" }]);
  const at = (s) => { const l = screen(p).split("\n"), row = l.findIndex((x) => x.includes(s)); return { name: "mouse", btn: 0, press: true, row: row + 1, col: cols(l[row].slice(0, l[row].indexOf(s))) + 2 }; };
  p.key(at("[PR #5]")); assert.deepEqual([p.urls, p.card], [["https://github.com/o/r/pull/5"], null]);
  p.key(at("끝남")); assert.match(screen(p), /옛일/);
  p.key(at("결과 보기")); assert.equal(p.card.key, "local/a/1");
  p.key(at("다시 맡기기")); assert.equal(p.card.picks[0], 1); assert.equal(p.card.typing, true);
  p.key(at("‹ 작업")); assert.equal(p.card, null);
});

test("모든 줄이 어느 크기에서도 칸을 넘지 않는다", async () => {
  const long = "아주 긴 한글 제목이 두 줄을 넘어가면 잘려야 한다 ".repeat(5);
  for (const [width, height] of [[24, 12], [46, 30], [80, 50]]) {
    const p = make([{ id: "1", column: "review", kind: "question", title: long, note: long, questions: [Q(long), Q("둘")] }, { id: "2", column: "progress", title: long }, { id: "3", column: "queued", title: long, host: "far" }], { text: async () => long, lead: (t) => t, worker: () => ({ now: long, steps: Array(30).fill({ at: 1, done: true, text: long }), changed: Array(9).fill({ path: long, add: 1, del: 1 }) }) });
    Object.assign(p, { width, height }); p.trouble.set("far", long);
    const ok = () => { const { rows } = p.frame(); assert.equal(rows.length, height); for (const r of rows) assert.equal(cols(strip(r)), width, strip(r)); };
    ok(); for (const id of ["1", "2", "3"]) { await p.openCard(`local/a/${id}`); ok(); press(p, "pagedown"); ok(); p.card.text.set(long); p.card.typing = true; ok(); p.card = null; }
  }
});

test("일꾼 기록: 마지막에 시킨 말 뒤만, 읽기는 묶고, 고친 줄 수를 센다", () => {
  const a = (id, name, args) => ({ type: "message", timestamp: "2026-01-01T00:00:00Z", message: { role: "assistant", content: [{ type: "toolCall", id, name, arguments: args }] } }), r = (id, isError) => ({ type: "message", message: { role: "toolResult", toolCallId: id, isError } }), u = { type: "message", message: { role: "user", content: "x" } };
  const d = digest([u, a("0", "bash", { command: "옛일" }), u, a("1", "read", { path: "/a/b.ts" }), r("1"), a("2", "read", { path: "/a/c.ts" }), r("2"), a("3", "edit", { path: "/a/b.ts", edits: [{ oldText: "1", newText: "1\n2" }] }), r("3"), a("4", "bash", { command: "# 시험\ncd /x && npm test" })]);
  assert.deepEqual(d.steps.map((s) => s.text), ["읽음 파일 2개", "고침 /a/b.ts", "$ npm test"]);
  assert.deepEqual([d.now, d.changed], ["$ npm test", [{ path: "/a/b.ts", add: 2, del: 1 }]]);
  assert.equal(stepOf("bash", {}), "$ ");
  fs.mkdirSync(path.join(tmp, "s/--a--"), { recursive: true });
  fs.writeFileSync(path.join(tmp, "s/--a--/1_q-a-1-review.jsonl"), "{}\n");
  assert.equal(workerOf("q-a-1", path.join(tmp, "s")), null);
  fs.writeFileSync(path.join(tmp, "s/--a--/1_q-a-1.jsonl"), `${JSON.stringify({ type: "session", cwd: "/w" })}\n{"반쪽`);
  assert.equal(workerOf("q-a-1", path.join(tmp, "s")).cwd, "/w");
});

test("카드 본문: 결과 카드는 가장 새 결과, 질문 카드는 무엇을 하는 일인지", () => {
  const t = "# 제목\n\n## 결과 · 새것\n새 결과\n\n## 답 · 어제\n답\n\n## 결과 · 옛것\n옛 결과\n\n## 목적\n왜 하나\n";
  assert.deepEqual([lead(t, "result"), lead(t, "question"), lead("글만", "result")], ["새 결과", "왜 하나", ""]);
});

test("큐 폴더가 바뀌면 도장이 바뀐다", async () => {
  fs.mkdirSync(path.join(tmp, "q/a/todo"), { recursive: true });
  const one = queueStamp(path.join(tmp, "q")); await tick(); fs.writeFileSync(path.join(tmp, "q/a/todo/1.md"), "");
  assert.notEqual(queueStamp(path.join(tmp, "q")), one);
});
