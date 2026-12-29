// 세 칸 화면. 상태와 키 처리, 그리기를 맡는다. 터미널 입출력은 deck.mjs 가 한다.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { qwertyOf } from "../q/tui.mjs";
import { S, paint, pad, fit, cols, bgRow, markdown, wrapSpans, oneLine, Editor } from "./text.mjs";
import { Chat, SessionFile, Transcript } from "./chat.mjs";
import { COLUMNS, cardText, recentDirs, run } from "./sources.mjs";

const HOME = os.homedir();
export const tilde = (p) => (p === HOME ? "~" : p?.startsWith(`${HOME}/`) ? `~${p.slice(HOME.length)}` : p ?? "");
export const age = (at, now = Date.now()) => {
  const m = Math.floor(Math.max(0, now - at) / 60000);
  return !at ? "" : m < 1 ? "방금" : m < 60 ? `${m}분` : m < 1440 ? `${Math.floor(m / 60)}시간` : `${Math.floor(m / 1440)}일`;
};
export const took = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s}초` : s < 3600 ? `${Math.floor(s / 60)}분 ${s % 60}초` : `${Math.floor(s / 3600)}시간 ${Math.floor((s % 3600) / 60)}분`;
};
const DOT = { working: paint(S.yellow, "▶"), ask: paint(S.mag, "?"), error: paint(S.red, "✗"), unread: paint(S.green, "●"), idle: paint(S.dim, "○") };
const MARK = { review: paint(S.green, "◑"), progress: paint(S.yellow, "◔"), queued: paint(S.dim, "○"), done: paint(S.mag, "✓") };
const TONE = { red: S.red, yellow: S.yellow, dim: S.dim };
const DONE_MAX = 30;

export function widths(w, focus) {
  if (w >= 140) { const left = 30, right = Math.min(56, Math.floor(w * 0.27)); return { left, mid: w - left - right - 2, right }; }
  if (w >= 90) return focus === "right" ? { left: 0, mid: w - 41, right: 40 } : { left: 28, mid: w - 29, right: 0 };
  return { left: focus === "left" ? w : 0, mid: focus === "mid" ? w : 0, right: focus === "right" ? w : 0 };
}

export class App {
  constructor({ width = 160, height = 45, store = null, cwd = process.cwd(), draw = () => {}, quit = () => {}, command = "pi", exec = run } = {}) {
    Object.assign(this, { width, height, store, cwd, draw, quit, command, exec });
    this.light = false; this.focus = "mid";
    this.panes = []; this.cards = new Map(); this.trouble = new Map(); this.chats = []; this.pins = new Set();
    this.view = null; this.scroll = 0; this.tools = false; this.drafts = new Map();
    this.pick = { left: null, right: null }; this.top = { left: 0, right: 0 };
    this.fold = new Set(["done"]); this.search = new Editor(); this.searching = false;
    this.picker = null; this.flash = null; this.cache = new WeakMap(); this.hits = { left: [], right: [] };
    this.restore();
  }
  // ---------- 저장 ----------
  restore() {
    let s = null;
    try { s = JSON.parse(fs.readFileSync(this.store, "utf8")); } catch {}
    this.pins = new Set(s?.pins ?? []);
    this.chats = (s?.chats ?? []).map((c) => this.makeChat(c));
  }
  save() {
    if (!this.store) return;
    const chats = this.chats.filter((c) => c.file && c.title).map(({ file, cwd, title, at, pinned }) => ({ file, cwd, title, at, pinned }));
    fs.mkdirSync(path.dirname(this.store), { recursive: true });
    fs.writeFileSync(`${this.store}.tmp`, JSON.stringify({ chats, pins: [...this.pins] }, null, 1), { mode: 0o600 });
    fs.renameSync(`${this.store}.tmp`, this.store);
  }
  makeChat(c) {
    return new Chat({ ...c, command: this.command, onChange: (chat) => {
      if (chat === this.view?.chat && chat.unread) chat.unread = false;
      if (!chat.busy && chat.file && chat.savedAt !== chat.at) { chat.savedAt = chat.at; this.save(); }
      this.draw();
    } });
  }
  say(text, tone = "yellow", ms = 4000) { this.flash = { text, tone, until: Date.now() + ms }; this.draw(); setTimeout(() => this.draw(), ms + 20).unref?.(); }
  // ---------- 왼쪽·오른쪽 줄 ----------
  leftRows() {
    const items = [
      ...this.chats.map((c) => ({ type: "chat", chat: c, key: c.key ??= `chat${++App.seq}`, project: path.basename(c.cwd) || "/", title: c.title || "새 대화", state: c.state, at: c.at, pinned: c.pinned })),
      ...this.panes.map((p) => ({ ...p, pinned: this.pins.has(p.key) })),
    ];
    const rows = [];
    const group = (name, list) => { if (list.length) rows.push({ head: name }, ...list); };
    group("고정됨", items.filter((i) => i.pinned));
    const rest = items.filter((i) => !i.pinned), names = [...new Set(rest.map((i) => i.project))].sort((a, b) => a.localeCompare(b, "ko"));
    for (const n of names) group(n, rest.filter((i) => i.project === n));
    return rows;
  }
  rightRows() {
    const words = this.search.text.toLowerCase().split(/\s+/).filter(Boolean);
    const all = [...this.cards.values()].flat().filter((c) => words.every((w) => `${c.title} ${c.ref} ${c.host}`.toLowerCase().includes(w)));
    return COLUMNS.flatMap(([id, name]) => {
      const list = all.filter((c) => c.column === id).sort((a, b) => b.at - a.at);
      const open = words.length ? list.length > 0 : !this.fold.has(id);
      const shown = id === "done" ? list.slice(0, DONE_MAX) : list;
      return [{ type: "column", key: `col:${id}`, id, name, count: list.length, open }, ...(open ? shown : []), ...(open && shown.length < list.length ? [{ head: `외 ${list.length - shown.length}장 · / 로 찾기` }] : [])];
    });
  }
  move(side, by) {
    const rows = (side === "left" ? this.leftRows() : this.rightRows()).filter((r) => r.key);
    if (!rows.length) return;
    const at = rows.findIndex((r) => r.key === this.pick[side]);
    this.pick[side] = rows[Math.max(0, Math.min(rows.length - 1, at < 0 ? 0 : at + by))].key;
  }
  picked(side) {
    const rows = (side === "left" ? this.leftRows() : this.rightRows()).filter((r) => r.key);
    return rows.find((r) => r.key === this.pick[side]) ?? null;
  }
  // ---------- 열기 ----------
  show(view) { this.view = view; this.scroll = 0; this.picker = null; this.focus = "mid"; this.draw(); }
  openChat(chat) { chat.load(); chat.unread = false; this.show({ type: "chat", chat }); }
  newChat(cwd) {
    const chat = this.makeChat({ cwd });
    this.chats.push(chat);
    chat.start();
    this.openChat(chat);
    this.pick.left = this.leftRows().find((r) => r.chat === chat)?.key ?? null;
  }
  openPane(p) {
    if (!p.session) return this.jump(p.key);
    const file = new SessionFile(p.session);
    file.read();
    this.show({ type: "pane", key: p.key, title: p.title, project: p.project, file, log: file.transcript() });
  }
  async jump(key) {
    const r = await this.exec("rexboard", ["jump", key]);
    if (!r.ok) this.say(`그 창으로 가지 못했다: ${r.why}`, "red");
  }
  async openCard(card) {
    const view = { type: "card", card, text: "읽는 중" };
    this.show(view);
    this.scroll = Infinity;
    view.text = await cardText(card);
    this.draw();
  }
  // 열린 창의 대화가 늘었으면 다시 읽는다.
  tick() {
    const v = this.view;
    if (v?.type === "pane" && v.file.read()) v.log = v.file.transcript();
    this.draw();
  }
  openPicker() { this.picker = { input: new Editor(), pick: 0, dirs: [...new Set([this.cwd, HOME, ...recentDirs()])] }; this.focus = "mid"; }
  pickerRows() {
    const t = this.picker.input.text.trim(), full = path.resolve(t.replace(/^~(?=\/|$)/, HOME));
    const typed = /^[~/]/.test(t) && fs.existsSync(full) && fs.statSync(full).isDirectory() ? [full] : [];
    return [...new Set([...typed, ...this.picker.dirs.filter((d) => tilde(d).toLowerCase().includes(t.toLowerCase()))])];
  }
  get editor() {
    const c = this.view?.chat;
    if (!c) return null;
    if (!this.drafts.has(c)) this.drafts.set(c, new Editor());
    return this.drafts.get(c);
  }
  // ---------- 키 ----------
  key(k) {
    if (k.name === "mouse") { this.mouse(k); return this.draw(); }
    if (k.name === "ctrl+c") { this.interrupt(); return this.draw(); }
    if (this.picker) this.pickerKey(k);
    else if (k.name === "ctrl+n") this.openPicker();
    else if (this.searching) this.searchKey(k);
    else if (k.name === "tab" || k.name === "shift+tab") { const o = ["left", "mid", "right"]; this.focus = o[(o.indexOf(this.focus) + (k.name === "tab" ? 1 : 2)) % 3]; if (this.focus !== "mid" && !this.picked(this.focus)) { this.pick[this.focus] = null; this.move(this.focus, 0); } }
    else if (k.name === "ctrl+o") this.tools = !this.tools;
    else if (k.name === "pageup" || k.name === "pagedown") this.scrollBy(k.name === "pageup" ? this.height - 10 : 10 - this.height);
    else if (this.focus === "mid") this.midKey(k);
    else this.listKey(this.focus, k);
    this.draw();
  }
  scrollBy(n) { this.scroll = Math.max(0, Math.min(this.scrollMax ?? 0, Math.min(this.scroll, this.scrollMax ?? 0) + n)); }
  interrupt() {
    if (this.view?.type === "chat" && this.focus === "mid" && this.editor.text) return this.editor.set("");
    const busy = this.chats.filter((c) => c.busy).length;
    if (busy && !(this.quitUntil > Date.now())) { this.quitUntil = Date.now() + 4000; return this.say(`일하는 대화 ${busy}개가 멈춘다. Ctrl+C 를 한 번 더 누르면 끈다`, "red"); }
    this.quit();
  }
  pickerKey(k) {
    const p = this.picker, rows = this.pickerRows();
    if (k.name === "esc") this.picker = null;
    else if (k.name === "up" || k.name === "down") p.pick = Math.max(0, Math.min(rows.length - 1, p.pick + (k.name === "up" ? -1 : 1)));
    else if (k.name === "enter") { if (rows[p.pick]) this.newChat(rows[p.pick]); }
    else if (k.text != null) { p.input.insert(oneLine(k.text) || " "); p.pick = 0; }
    else if (p.input.key(k.name)) p.pick = 0;
  }
  searchKey(k) {
    if (k.name === "esc") { this.search.set(""); this.searching = false; }
    else if (k.name === "enter" || k.name === "down" || k.name === "tab") { this.searching = false; this.pick.right = this.rightRows().find((r) => r.type === "card")?.key ?? this.pick.right; }
    else if (k.text != null) this.search.insert(oneLine(k.text) || " ");
    else this.search.key(k.name);
  }
  listKey(side, k) {
    const name = k.name.length === 1 ? qwertyOf(k.name) ?? k.name : k.name, it = this.picked(side);
    if (name === "j" || name === "down") this.move(side, 1);
    else if (name === "k" || name === "up") this.move(side, -1);
    else if (name === "g" || name === "home") this.move(side, -1e6);
    else if (name === "G" || name === "end") this.move(side, 1e6);
    else if (name === "n") this.openPicker();
    else if (name === "/") { this.focus = "right"; this.searching = true; }
    else if (name === "esc" && side === "right" && this.search.text) this.search.set("");
    else if (name === "enter" || name === " ") this.activate(it);
    else if (side === "left" && name === "p" && it) {
      if (it.chat) it.chat.pinned = !it.chat.pinned;
      else if (!this.pins.delete(it.key)) this.pins.add(it.key);
      this.save();
    } else if (side === "left" && name === "x" && it) {
      if (!it.chat) this.say("Rex 창은 여기서 닫지 않는다");
      else if (it.chat.busy) this.say("일하는 대화다. 멈춘 뒤에 뺀다");
      else { this.move(side, 1); if (this.pick.left === it.key) this.move(side, -1); this.chats = this.chats.filter((c) => c !== it.chat); it.chat.close(); if (this.view?.chat === it.chat) this.view = null; this.save(); this.say("목록에서 뺐다. 세션 파일은 남아 있다", "dim"); }
    }
  }
  activate(it) {
    if (!it) return;
    if (it.type === "column") { if (!this.fold.delete(it.id)) this.fold.add(it.id); }
    else if (it.type === "chat") this.openChat(it.chat);
    else if (it.type === "pane") this.openPane(it);
    else this.openCard(it);
  }
  midKey(k) {
    const v = this.view;
    if (v?.type !== "chat") {
      if (k.name === "up") this.scrollBy(1);
      else if (k.name === "down") this.scrollBy(-1);
      else if (k.name === "enter" && v?.type === "pane") this.jump(v.key);
      else if (k.name === "enter" && !v) this.openPicker();
      else if (k.name === "esc") { this.focus = v?.type === "card" ? "right" : "left"; if (!this.picked(this.focus)) this.move(this.focus, 0); }
      return;
    }
    const chat = v.chat, ask = chat.asks[0], ed = this.editor;
    if (ask) return this.askKey(chat, ask, k);
    if (k.name === "enter") {
      const text = ed.text.trim();
      if (!text) return;
      ed.set(""); this.scroll = 0;
      chat.prompt(text).then((ok) => { if (!ok && !ed.text) { ed.set(text); this.draw(); } });
    } else if (["shift+enter", "alt+enter", "ctrl+j"].includes(k.name)) ed.insert("\n");
    else if (k.name === "esc") { if (chat.busy) chat.abort().then((back) => { if (back) ed.set([back, ed.text].filter(Boolean).join("\n")); this.draw(); }); }
    else if (k.name === "ctrl+p") { if (chat.busy) this.say("일하는 중에는 모델을 바꾸지 않는다"); else chat.cycleModel(); }
    else if (k.text != null) ed.insert(k.text);
    else ed.key(k.name, this.inputWidth);
  }
  askKey(chat, ask, k) {
    if (k.name === "esc") return chat.answer(undefined);
    if (ask.method === "select") {
      const n = ask.options.length;
      if (k.name === "up" || k.name === "down") ask.pick = (ask.pick + (k.name === "up" ? n - 1 : 1)) % n;
      else if (/^[1-9]$/.test(k.name) && +k.name <= n) ask.pick = +k.name - 1;
      else if (k.name === "enter") chat.answer(ask.options[ask.pick]);
      return;
    }
    if (ask.method === "confirm") { const c = qwertyOf(k.name) ?? k.name; if (c === "y") chat.answer(true); else if (c === "n") chat.answer(false); return; }
    ask.input ??= new Editor(ask.prefill ?? "");
    if (k.name === "enter") chat.answer(ask.input.text);
    else if (["shift+enter", "alt+enter", "ctrl+j"].includes(k.name)) ask.input.insert("\n");
    else if (k.text != null) ask.input.insert(k.text);
    else ask.input.key(k.name, this.inputWidth);
  }
  mouse(k) {
    const { left, mid } = widths(this.width, this.focus), x = k.col - 1;
    const side = left && x < left ? "left" : mid && x < (left ? left + 1 : 0) + mid ? "mid" : "right";
    if (k.btn === 64 || k.btn === 65) { const up = k.btn === 64; if (side === "mid") this.scrollBy(up ? 3 : -3); else this.move(side, up ? -1 : 1); return; }
    if (k.btn !== 0 || !k.press) return;
    this.searching = false;
    if (this.picker) { if (side !== "mid") this.picker = null; else return; }
    this.focus = side;
    if (side === "mid") return;
    const it = this.hits[side][k.row - 1];
    if (it === "search") this.searching = true;
    else if (it) { this.pick[side] = it.key; this.activate(it); }
  }
  // ---------- 그리기 ----------
  get bg() { return this.light ? { bubble: "\x1b[48;5;254m", pick: "\x1b[48;5;252m", soft: "\x1b[48;5;254m" } : { bubble: "\x1b[48;5;237m", pick: "\x1b[48;5;239m", soft: "\x1b[48;5;236m" }; }
  frame() {
    const w = widths(this.width, this.focus), body = this.height - 1;
    this.cursor = null;
    const parts = [];
    let x = 0;
    for (const side of ["left", "mid", "right"]) {
      if (!w[side]) { this.hits[side] = []; continue; }
      const lines = this[`${side}Pane`](w[side], body, x), at = x;
      // 칸마다 가로 자리를 직접 잡는다. 이모지 폭을 터미널이 다르게 세어도 세로줄이 밀리지 않는다.
      parts.push((i) => `\x1b[${at ? at : 1}G${at ? paint(S.dim, "│") : ""}${pad(lines[i] ?? "", w[side])}`);
      x += w[side] + 1;
    }
    const rows = Array.from({ length: body }, (_, i) => parts.map((p) => p(i)).join(""));
    rows.push(pad(this.footer(), this.width));
    return { rows, cursor: this.cursor };
  }
  footer() {
    if (this.flash && this.flash.until > Date.now()) return ` ${paint(TONE[this.flash.tone], this.flash.text)}`;
    const v = this.view, ask = v?.chat?.asks[0];
    const hint = this.picker ? "↑↓ 고르기 · Enter 대화 열기 · Esc 닫기"
      : this.searching ? "Enter 결과로 · Esc 지우기"
      : this.focus === "left" ? "j/k 고르기 · Enter 열기 · n 새 대화 · p 고정 · x 빼기 · Tab 다음 칸 · Ctrl+C 끄기"
      : this.focus === "right" ? "j/k 고르기 · Enter 열기·접기 · / 검색 · Tab 다음 칸 · Ctrl+C 끄기"
      : ask ? "답을 고른다 · Esc 취소"
      : v?.type === "chat" ? `${v.chat.busy ? "Enter 끼어들기 · Esc 멈추기" : "Enter 보내기 · Ctrl+P 모델"} · Shift+Enter 줄바꿈 · Ctrl+O 도구 · PgUp/PgDn · Tab 다음 칸`
      : v?.type === "pane" ? "Enter 그 창으로 가기 · ↑↓ 넘기기 · Ctrl+O 도구 · Esc 목록"
      : v ? "↑↓ 넘기기 · Esc 목록" : "Ctrl+N 새 대화 · Tab 다음 칸 · Ctrl+C 끄기";
    return ` ${paint(S.dim, hint)}`;
  }
  title(text, on, w) { return on ? paint(S.bold, fit(` ${text}`, w)) : paint(S.dim, fit(` ${text}`, w)); }
  list(side, rows, lines, h, offset) {
    const at = rows.findIndex((r) => r.key && r.key === this.pick[side]);
    const from = lines.findIndex((l) => l.row === at), to = lines.findLastIndex((l) => l.row === at);
    let top = this.top[side];
    if (at >= 0 && from < top) top = from <= 1 ? 0 : from;
    if (at >= 0 && to >= top + h) top = to - h + 1;
    this.top[side] = top = Math.max(0, Math.min(top, lines.length - h));
    const shown = lines.slice(top, top + h);
    this.hits[side] = [...Array(offset).fill(null), ...shown.map((l) => (rows[l.row]?.key ? rows[l.row] : null))];
    return shown.map((l) => l.text);
  }
  leftPane(w, h) {
    const rows = this.leftRows(), lines = [], on = this.focus === "left";
    rows.forEach((r, i) => {
      if (r.head) { if (i) lines.push({ row: -1, text: "" }); lines.push({ row: i, text: paint(S.dim, fit(` ${r.head}`, w)) }); return; }
      const open = r.chat ? r.chat === this.view?.chat : this.view?.type === "pane" && this.view.key === r.key;
      const tail = `${r.type === "pane" ? `${r.host === "local" ? "" : `${r.host} `}↗ ` : ""}${r.state === "working" && r.chat ? took(Date.now() - r.chat.runAt) : age(r.at)}`;
      const name = pad(r.title, w - cols(tail) - 5);
      const text = ` ${DOT[r.state]} ${open || r.state === "unread" || r.state === "ask" ? paint(S.bold, name) : name} ${paint(S.dim, tail)} `;
      lines.push({ row: i, text: on && r.key === this.pick.left ? bgRow(this.bg.pick, text, w) : open ? bgRow(this.bg.soft, text, w) : text });
    });
    const head = [this.title("세션", on, w), ""], bad = this.trouble.get("rexboard");
    const foot = bad ? [paint(S.red, fit(` 창 목록 오류: ${bad}`, w))] : [];
    if (!rows.length) return [...head, paint(S.dim, " 대화가 없다"), paint(S.dim, " n 으로 새로 연다"), ...foot];
    const room = h - head.length - foot.length, body = this.list("left", rows, lines, room, head.length);
    return [...head, ...body, ...Array(room - body.length).fill(""), ...foot];
  }
  rightPane(w, h, x) {
    const rows = this.rightRows(), lines = [], on = this.focus === "right";
    rows.forEach((r, i) => {
      const mark = (t) => (on && !this.searching && r.key === this.pick.right ? bgRow(this.bg.pick, t, w) : this.view?.card?.key === r.key && r.key ? bgRow(this.bg.soft, t, w) : t);
      if (r.head) return lines.push({ row: i, text: paint(S.dim, `   ${r.head}`) });
      if (r.type === "column") { if (i) lines.push({ row: -1, text: "" }); return lines.push({ row: i, text: mark(` ${MARK[r.id]} ${paint(S.bold, r.name)} ${paint(S.dim, `${r.count}${r.open || !r.count ? "" : " ▸"}`)}`) }); }
      const title = wrapSpans([[r.title, ""]], w - 5);
      const two = title.length > 2 ? [title[0], fit(`${title[1]} ${title[2]}`, w - 5)] : title;
      two.forEach((t, k) => lines.push({ row: i, text: mark(`   ${k ? " " : ""}${t}`) }));
      const kind = r.column === "review" ? (r.kind === "question" ? "질문 · " : "결과 · ") : "";
      lines.push({ row: i, text: mark(`    ${paint(S.dim, fit(`${kind}${r.ref}${r.host === "local" ? "" : ` · ${r.host}`} · ${age(r.at)}`, w - 5))}`) });
    });
    const box = this.searching || this.search.text ? `/ ${this.search.text}` : paint(S.dim, "/ 작업 검색");
    if (this.searching) this.cursor = { row: 1, col: x + 1 + cols("/ ") + cols(this.search.ch.slice(0, this.search.at).join("")) };
    const head = [this.title("작업", on, w), bgRow(this.bg.soft, ` ${box}`, w), ""];
    const foot = [...this.trouble].filter(([k]) => k !== "rexboard").map(([k, why]) => paint(S.red, fit(` ${k} 큐 오류: ${why}`, w)));
    const room = h - head.length - foot.length, body = this.list("right", rows, lines, room, head.length);
    this.hits.right[1] = "search";
    return [...head, ...body, ...Array(Math.max(0, room - body.length)).fill(""), ...foot];
  }
  midPane(w, h, x) {
    const on = this.focus === "mid", tw = Math.min(100, w - 4), gap = Math.floor((w - tw) / 2), ind = " ".repeat(gap);
    this.inputWidth = tw - 2;
    if (this.picker) return this.pickerPane(w, h, x, tw, gap);
    const v = this.view;
    if (!v) return [this.title("deck", on, w), "", "", `${ind}열린 대화가 없다`, "", `${ind}${paint(S.dim, "Ctrl+N  폴더를 골라 새 대화를 연다")}`, `${ind}${paint(S.dim, "Tab     왼쪽 세션이나 오른쪽 작업으로 간다")}`];
    const name = v.type === "chat" ? `${v.chat.title || "새 대화"} · ${tilde(v.chat.cwd)}` : v.type === "pane" ? `${v.title} · ${v.project} · 읽기만` : `${v.card.ref} · ${v.card.host === "local" ? "이 기기" : v.card.host}`;
    const head = [this.title(name, on, w), ""];
    const foot = v.type === "chat" ? this.inputBox(v.chat, tw, x + gap, h) : [];
    const room = Math.max(1, h - head.length - foot.length);
    const lines = v.type === "card" ? this.cardLines(v, tw) : this.logLines(v.type === "chat" ? v.chat.log : v.log, tw, v.type === "chat" && v.chat.busy ? v.chat : null);
    this.scrollMax = Math.max(0, lines.length - room);
    // 위를 읽는 동안 아래에 글이 늘면 보던 자리를 지킨다.
    if (this.seen?.view === v && this.seen.w === tw && this.scroll > 0 && this.scroll !== Infinity && lines.length > this.seen.n) this.scroll += lines.length - this.seen.n;
    this.seen = { view: v, w: tw, n: lines.length };
    const back = Math.min(this.scroll, this.scrollMax), end = lines.length - back;
    const body = lines.slice(Math.max(0, end - room), end);
    while (body.length < room) body.push("");
    if (back && v.type !== "card") body[room - 1] = paint(S.dim, `↓ 아래에 ${back}줄 더 있다`);
    this.cursorShift(head.length + room, on);
    return [...head, ...[...body, ...foot].map((l) => ind + l)];
  }
  cursorShift(rows, on) { if (this.inputCursor) { if (on) this.cursor = { row: this.inputCursor.row + rows, col: this.inputCursor.col }; this.inputCursor = null; } }
  cardLines(v, w) {
    const c = v.card;
    return [...markdown(v.text, w), ...(c.note ? ["", paint(S.bold, "봇 의견"), ...markdown(c.note, w)] : []), "", paint(S.dim, "답하기와 확인은 q watch 에서 한다")];
  }
  logLines(log, w, live) {
    const out = [];
    log.turns.forEach((t, i) => {
      const run = live && i === log.turns.length - 1 ? live : null, key = `${t.rev}|${w}|${this.tools}|${this.light}`;
      let hit = this.cache.get(t);
      if (run || hit?.key !== key) { hit = { key: run ? null : key, lines: this.turnLines(t, w, run, log) }; this.cache.set(t, hit); }
      for (const l of hit.lines) out.push(l);
    });
    return out;
  }
  turnLines(t, w, run, log) {
    const out = [];
    if (t.user != null) {
      const bw = Math.max(10, Math.floor(w * 0.72)), text = wrapUser(t.user + (t.images ? `\n[그림 ${t.images}장]` : ""), bw - 2);
      const size = Math.max(...text.map(cols)) + 2;
      out.push("", ...text.map((l) => " ".repeat(Math.max(0, w - size)) + bgRow(this.bg.bubble, ` ${l}`, size)), "");
    }
    const n = t.parts.filter((p) => p.t === "tool").length;
    if (t.user != null || n) out.push(paint(S.dim, `${run ? `작업 중 ${took(Date.now() - run.runAt)}` : `작업함 ${took(t.end - t.start)}`}${n ? ` · 도구 ${n}번` : ""}`), "");
    let lastTool = false;
    const text = (s) => { if (lastTool) out.push(""); lastTool = false; out.push(...markdown(s, w), ""); };
    for (const p of t.parts) {
      if (p.t === "text") text(p.text);
      else if (p.t === "note") out.push(...wrapSpans([[p.text, TONE[p.tone] ?? S.dim]], w), "");
      else if (this.tools) { lastTool = true; out.push(`${p.error ? paint(S.red, "✗") : p.done ? paint(S.green, "✓") : paint(S.yellow, "▶")} ${fit(`${p.name} ${paint(S.dim, p.arg)}`, w - 2)}`); }
    }
    if (lastTool) out.push("");
    if (run) {
      for (const s of log.live ?? []) if (s?.trim()) text(s);
      const now = t.parts.findLast((p) => p.t === "tool" && !p.done);
      out.push(paint(S.yellow, "▶ ") + paint(S.dim, fit(run.status || (now ? `${now.name} ${now.arg}` : log.live?.length ? "쓰는 중" : "생각하는 중"), w - 2)), "");
    }
    return out;
  }
  inputBox(chat, w, x, h) {
    const ask = chat.asks[0], rule = paint(S.dim, "─".repeat(w));
    const info = paint(S.dim, fit([chat.model || (chat.proc ? "pi 여는 중" : "말을 걸면 pi 가 이어서 연다"), chat.percent == null ? "" : `대화 ${Math.round(chat.percent)}% 참`, chat.queued ? `기다리는 말 ${chat.queued}개` : ""].filter(Boolean).join(" · "), w));
    const max = Math.max(1, Math.min(8, h - 8));
    const field = (ed, above) => {
      const l = ed.layout(w - 2), from = Math.max(0, Math.min(l.row - max + 1, l.lines.length - max));
      this.inputCursor = { row: above.length + l.row - from, col: x + 2 + l.col };
      return [...above, ...l.lines.slice(from, from + max).map((s, i) => (i + from ? "  " : paint(S.cyan, "❯ ")) + s), rule, info];
    };
    if (!ask) return field(this.editor, [rule]);
    const top = [paint(S.mag, "─".repeat(w)), ...wrapSpans([[oneLine(ask.title), S.bold]], w), ...(ask.message ? markdown(ask.message, w).slice(0, 10) : [])];
    if (ask.method === "select") {
      const room = Math.max(3, h - top.length - 8), from = Math.max(0, Math.min(ask.pick - room + 1, ask.options.length - room));
      return [...top, ...ask.options.slice(from, from + room).map((o, i) => { const t = fit(`${i + from === ask.pick ? "❯" : " "} ${i + from + 1}. ${oneLine(o)}`, w); return i + from === ask.pick ? bgRow(this.bg.pick, t, w) : t; }), rule, paint(S.dim, "↑↓ 고르기 · Enter 답하기")];
    }
    if (ask.method === "confirm") return [...top, "", `${paint(S.bold, "y")} 네   ${paint(S.bold, "n")} 아니요`, rule];
    return field((ask.input ??= new Editor(ask.prefill ?? "")), top);
  }
  pickerPane(w, h, x, tw, gap) {
    const p = this.picker, rows = this.pickerRows(), ind = " ".repeat(gap), room = h - 6, from = Math.max(0, p.pick - room + 1);
    this.cursor = { row: 3, col: x + gap + 2 + cols(p.input.ch.slice(0, p.input.at).join("")) };
    const list = rows.length ? rows.slice(from, from + room).map((d, i) => { const t = fit(` ${tilde(d)}`, tw); return ind + (i + from === p.pick ? bgRow(this.bg.pick, t, tw) : t); }) : [`${ind}${paint(S.dim, "맞는 폴더가 없다. 전체 경로를 적어도 된다")}`];
    return [this.title("새 대화를 열 폴더", true, w), "", "", `${ind}${paint(S.cyan, "❯ ")}${p.input.text}`, "", ...list];
  }
}
App.seq = 0;
const wrapUser = (s, w) => { const all = s.split("\n").flatMap((l) => wrapSpans([[oneLine(l), ""]], w)); return all.length > 30 ? [...all.slice(0, 30), `… ${all.length - 30}줄 더`] : all; };
