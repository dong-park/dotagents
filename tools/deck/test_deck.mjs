// 시험: node --test tools/deck/test_deck.mjs. 진짜 pi·q·rexboard 는 부르지 않는다.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { App, widths, took } from "./app.mjs";
import { Chat, SessionFile } from "./chat.mjs";
import { Editor, markdown, cols, clean } from "./text.mjs";
import { cardsOf, columnOf, paneOf, run } from "./sources.mjs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "deck-test-"));
const strip = (s) => s.replace(/\x1b\[[0-9;]*[mG]/g, "");
const until = async (f, ms = 5000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) assert.fail("기다리던 상태가 오지 않았다"); await new Promise((r) => setTimeout(r, 10)); } };
const type = (app, text) => [...text].forEach((ch) => app.key({ name: ch, text: ch }));
const screen = (app) => app.frame().rows.map(strip).join("\n");

const fake = path.join(tmp, "pi");
fs.writeFileSync(fake, `#!${process.execPath}
const out = (o) => process.stdout.write(JSON.stringify(o) + "\\n");
let buf = "";
const say = (text) => { out({ type: "message_update", assistantMessageEvent: { type: "text_delta", contentIndex: 0, delta: text } });
  out({ type: "message_end", message: { role: "assistant", timestamp: Date.now(), content: [{ type: "text", text }] } }); out({ type: "agent_end", messages: [] }); out({ type: "agent_settled", aborted: false }); };
process.stdin.on("end", () => process.exit(0));
process.stdin.on("data", (d) => { buf += d; const l = buf.split("\\n"); buf = l.pop(); for (const x of l) {
  const c = JSON.parse(x);
  if (c.type === "extension_ui_response") { say("고른 값 " + JSON.stringify(c.value ?? c.confirmed ?? "취소")); continue; }
  const data = { get_state: { sessionFile: ${JSON.stringify(path.join(tmp, "s.jsonl"))}, model: { name: "Fake" }, thinkingLevel: "low" }, get_session_stats: { contextUsage: { percent: 12 } }, clear_queue: { steering: ["쌓인 말"], followUp: [] }, prompt: { disposition: "started" } }[c.type];
  if (c.type === "prompt" && c.message === "거절") { out({ type: "response", id: c.id, success: false, error: "안 됨" }); continue; }
  out({ type: "response", id: c.id, command: c.type, success: true, data });
  if (c.type === "abort") { out({ type: "message_end", message: { role: "assistant", timestamp: Date.now(), content: [], stopReason: "aborted" } }); out({ type: "agent_settled", aborted: true }); }
  if (c.type !== "prompt") continue;
  out({ type: "agent_start" });
  out({ type: "message_end", message: { role: "user", timestamp: Date.now(), content: [{ type: "text", text: c.message }] } });
  if (c.message === "죽어") process.exit(3);
  if (c.message === "골라") out({ type: "extension_ui_request", id: "u1", method: "select", title: "색", options: ["빨강", "파랑"] });
  else if (c.message !== "오래") say("답: **" + c.message + "**");
} });
`, { mode: 0o755 });
const makeApp = (o = {}) => new App({ width: 160, height: 40, store: path.join(tmp, `${Math.random()}.json`), command: fake, cwd: tmp, ...o });

test("모든 줄이 어느 폭에서도 창 폭을 넘지 않는다", () => {
  for (const width of [50, 100, 160, 260]) for (const focus of ["left", "mid", "right"]) {
    const app = makeApp({ width });
    app.focus = focus;
    app.cards.set("local", [{ type: "card", key: "a", ref: "리포/1", host: "local", column: "review", title: "아주 긴 한글 제목이 두 줄을 넘어가면 잘려야 한다 ".repeat(4), at: Date.now() }]);
    const w = widths(width, focus), total = [w.left, w.mid, w.right].filter(Boolean);
    assert.equal(total.reduce((a, b) => a + b + 1, -1), width);
    const { rows } = app.frame();
    assert.equal(rows.length, 40);
    for (const r of rows) assert.equal(cols(strip(r)), width);
  }
});

test("큐 상태가 네 칸으로 나뉜다", () => {
  assert.equal(columnOf({ state: "inbox" }), "review");
  assert.equal(columnOf({ state: "inbox", talking: true }), "progress");
  assert.equal(columnOf({ state: "todo", running: { pid: 1 } }), "progress");
  assert.equal(columnOf({ state: "todo", running: false }), "queued");
  assert.equal(columnOf({ state: "done", talking: true }), "done");
  const app = makeApp();
  app.cards.set("local", cardsOf({ queues: [{ items: [{ queue: "r", id: "1", state: "inbox", title: "검토할 것", kind: "question" }, { queue: "r", id: "2", state: "done", title: "끝난 것" }] }] }, "local"));
  assert.match(screen(app), /For review 1[\s\S]*검토할 것[\s\S]*질문 · r\/1/);
  assert.doesNotMatch(screen(app), /끝난 것/);
  app.focus = "right"; app.key({ name: "/", text: "/" }); type(app, "끝난");
  assert.match(screen(app), /끝난 것/);
  assert.doesNotMatch(screen(app), /검토할 것/);
});

test("열린 창 제목에서 프로젝트와 할 일을 가른다", () => {
  const p = paneOf({ key: "h/b", block_id: "b", host: "h", title: "▶ repo/main · 할 일 · 둘째", state: "working", updated_at: "2026-01-01T00:00:00Z" });
  assert.deepEqual([p.project, p.title, p.state, p.session], ["repo", "할 일 · 둘째", "working", null]);
});

test("새 대화를 열어 말하면 답이 보이고 저장된다. 다시 켜도 목록에 있다", async () => {
  const app = makeApp();
  app.key({ name: "ctrl+n" });
  type(app, tmp);
  app.key({ name: "enter" });
  const chat = app.view.chat;
  type(app, "안녕 하세요");
  app.key({ name: "enter" });
  await until(() => !chat.busy && chat.percent === 12 && chat.log.last?.parts.length);
  const s = screen(app);
  assert.match(s, /안녕 하세요/); assert.match(s, /답: 안녕 하세요/); assert.match(s, /Fake low · 대화 12% 참/);
  assert.equal(app.editor.text, "");
  await chat.close();
  app.save();
  const again = makeApp({ store: app.store });
  assert.equal(again.chats[0].title, "안녕 하세요");
  assert.equal(again.chats[0].proc, null);
});

test("Esc 는 멈추고 쌓인 말을 입력칸으로 돌려준다", async () => {
  const app = makeApp(); app.newChat(tmp);
  const chat = app.view.chat;
  type(app, "오래"); app.key({ name: "enter" });
  await until(() => chat.busy);
  assert.match(screen(app), /작업 중/);
  let quit = 0; app.quit = () => quit++;
  app.key({ name: "ctrl+c" }); assert.equal(quit, 0); app.key({ name: "ctrl+c" }); assert.equal(quit, 1);
  app.key({ name: "esc" });
  await until(() => !chat.busy && app.editor.text);
  assert.equal(app.editor.text, "쌓인 말");
  await chat.close();
});

test("확장이 묻는 말에 골라 답한다", async () => {
  const app = makeApp(); app.newChat(tmp);
  const chat = app.view.chat;
  type(app, "골라"); app.key({ name: "enter" });
  await until(() => chat.asks.length);
  assert.match(screen(app), /❯ 1\. 빨강/);
  app.key({ name: "down" }); app.key({ name: "enter" });
  await until(() => !chat.busy);
  assert.match(screen(app), /고른 값 "파랑"/);
  await chat.close();
});

test("거절된 말은 입력칸에 돌아오고, pi 가 죽으면 까닭이 보이고, 다음 말에 다시 뜬다", async () => {
  const app = makeApp(); app.newChat(tmp);
  const chat = app.view.chat;
  type(app, "거절"); app.key({ name: "enter" });
  await until(() => app.editor.text === "거절");
  app.key({ name: "ctrl+c" });
  type(app, "죽어"); app.key({ name: "enter" });
  await until(() => !chat.proc);
  assert.match(screen(app), /pi 가 끝났다: 코드 3/);
  assert.equal(chat.state, "error");
  app.editor.set("다시"); app.key({ name: "enter" });
  await until(() => !chat.busy && chat.log.last?.parts.some((p) => p.text === "답: **다시**"));
  await chat.close();
});

test("pi 명령이 없으면 화면이 죽지 않고 알린다", async () => {
  const app = makeApp({ command: path.join(tmp, "없는-pi") }); app.newChat(tmp);
  await until(() => app.view.chat.failed);
  assert.match(screen(app), /pi 가 끝났다/);
});

test("세션 파일은 지금 가지만 읽고, 늘어난 줄과 잘린 줄을 이어 읽는다", () => {
  const f = path.join(tmp, "branch.jsonl"), j = (o) => `${JSON.stringify(o)}\n`;
  const msg = (id, parentId, role, text) => j({ type: "message", id, parentId, message: { role, timestamp: 1000, content: [{ type: "text", text }] } });
  fs.writeFileSync(f, j({ type: "session", cwd: "/x" }) + msg("a", null, "user", "물음") + msg("b", "a", "assistant", "버린 답") + msg("c", "a", "assistant", "고른 답"));
  const s = new SessionFile(f);
  assert.ok(s.read());
  assert.deepEqual(s.transcript().turns[0].parts.map((p) => p.text), ["고른 답"]);
  const next = Buffer.from(msg("d", "c", "user", "이어서")), cut = next.length - 40;
  fs.appendFileSync(f, next.subarray(0, cut)); s.read();
  assert.equal(s.transcript().turns.length, 1);
  fs.appendFileSync(f, next.subarray(cut)); s.read();
  assert.equal(s.transcript().last.user, "이어서");
  assert.equal(s.read(), false);
});

test("위를 읽는 동안 글이 늘어도 보던 자리를 지킨다", () => {
  const app = makeApp({ height: 20 }), log = new Chat({ cwd: tmp }).log;
  for (let i = 0; i < 30; i++) log.add({ role: "user", content: `말${i}번`, timestamp: 1 });
  app.show({ type: "pane", key: "k", title: "t", project: "p", log, file: { read: () => false } });
  screen(app); app.scrollBy(20);
  const seen = screen(app).match(/말\d+번/)[0];
  log.add({ role: "user", content: "새 말", timestamp: 2 });
  assert.equal(screen(app).match(/말\d+번/)[0], seen);
});

test("입력칸: 한글 커서 자리, 줄 이동, 지우기", () => {
  const e = new Editor();
  e.insert("가나\n다라마");
  assert.deepEqual([e.layout(20).row, e.layout(20).col], [1, 6]);
  e.key("up", 20); e.insert("X");
  assert.equal(e.text, "가나X\n다라마");
  e.key("backspace"); e.key("home"); e.key("delete");
  assert.equal(e.text, "나\n다라마");
  assert.equal(e.key("up", 20), false);
  assert.equal(new Editor("가나다").layout(6).row, 1);
});

test("마크다운은 폭을 지키고 제어 문자를 뗀다", () => {
  const src = "# 제목\n긴 글 `code` **굵게** ".concat("한글 낱말 ".repeat(20), "\n\n- 하나\n  - 둘\n\n| 이름 | 값 |\n|---|---|\n| 가 | ", "길다 ".repeat(30), "|\n\n```js\n", "x".repeat(200), "\n```\n");
  for (const w of [20, 60, 100]) for (const l of markdown(src, w)) assert.ok(cols(l) <= w, `${w}: ${l}`);
  assert.equal(clean("a\x1b[31mb\x1b]0;t\x07c\x00\x9b"), "abc");
  assert.equal(took(125000), "2분 5초");
});

test("명령을 부를 때 stdin 을 닫고, 없는 명령도 까닭으로 돌려준다", async () => {
  assert.deepEqual(await run("cat", [], 3000), { ok: true, out: "", why: "" });
  const r = await run(path.join(tmp, "없는-명령"), []);
  assert.equal(r.ok, false); assert.match(r.why, /ENOENT/);
});

test("열린 창은 읽기만 하고 Enter 가 그 창으로 보낸다. 세션 파일을 모르면 바로 보낸다", () => {
  const calls = [], app = makeApp({ exec: async (...a) => { calls.push(a); return { ok: true }; } });
  const f = path.join(tmp, "pane.jsonl");
  fs.writeFileSync(f, `${JSON.stringify({ type: "message", id: "a", parentId: null, timestamp: "2026-01-01T00:00:09Z", message: { role: "user", timestamp: 1, content: "창 속 말" } })}\n`);
  app.panes = [{ type: "pane", key: "local/a", project: "가", title: "창", state: "idle", host: "local", session: f }, { type: "pane", key: "far/b", project: "나", title: "먼 창", state: "idle", host: "far", session: null }];
  app.focus = "left"; app.move("left", 0);
  app.key({ name: "enter" });
  assert.match(screen(app), /창 속 말/);
  assert.equal(calls.length, 0);
  app.key({ name: "enter" });
  assert.deepEqual(calls.pop(), ["rexboard", ["jump", "local/a"]]);
  app.focus = "left"; app.key({ name: "j", text: "j" }); app.key({ name: "enter" });
  assert.deepEqual(calls.pop(), ["rexboard", ["jump", "far/b"]]);
});

test("마우스로 눌러 연다", () => {
  const app = makeApp(), row = () => screen(app).split("\n").findIndex((l) => l.includes("Done")) + 1;
  app.cards.set("local", [{ type: "card", key: "a", ref: "r/1", host: "local", column: "done", title: "끝난 것", at: 1 }]);
  app.key({ name: "mouse", btn: 0, press: true, col: 150, row: row() });
  assert.match(screen(app), /끝난 것/);
  app.key({ name: "mouse", btn: 0, press: true, col: 150, row: row() });
  assert.doesNotMatch(screen(app), /끝난 것/);
  app.key({ name: "mouse", btn: 0, press: true, col: 150, row: 2 });
  assert.equal(app.searching, true);
});
