// 왼쪽 세션 칸과 오른쪽 작업 칸. 키 처리와 그리기만 한다. 터미널과 Rex 는 deck.mjs 가 잇는다.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { qwertyOf } from "../q/tui.mjs";
import { S, paint, pad, fit, cols, bgRow, markdown, wrapSpans, Line } from "./text.mjs";
import { COLUMNS } from "./sources.mjs";

const HOME = os.homedir();
export const tilde = (p) => (p === HOME ? "~" : p.startsWith(`${HOME}/`) ? `~${p.slice(HOME.length)}` : p);
export const age = (at, now = Date.now()) => {
  const m = Math.floor(Math.max(0, now - at) / 60000);
  return !at ? "" : m < 1 ? "방금" : m < 60 ? `${m}분` : m < 1440 ? `${Math.floor(m / 60)}시간` : `${Math.floor(m / 1440)}일`;
};
const DOT = { working: paint(S.yellow, "▶"), ask: paint(S.mag, "?"), error: paint(S.red, "✗"), unread: paint(S.green, "●"), idle: paint(S.dim, "○") };
const MARK = { review: paint(S.green, "◑"), progress: paint(S.yellow, "◔"), queued: paint(S.dim, "○"), done: paint(S.mag, "✓") };
const DONE_MAX = 30;

class Panel {
  constructor({ width = 32, height = 40, draw = () => {} } = {}) { Object.assign(this, { width, height, draw, light: false, pick: null, top: 0, hits: [], flash: null, input: new Line() }); }
  get bg() { return this.light ? { pick: "\x1b[48;5;252m", soft: "\x1b[48;5;254m" } : { pick: "\x1b[48;5;239m", soft: "\x1b[48;5;236m" }; }
  say(text, style = S.yellow, ms = 5000) { this.flash = { text, style, until: Date.now() + ms }; this.draw(); setTimeout(() => this.draw(), ms + 20).unref(); }
  get picked() { return this.rows().find((r) => r.key && r.key === this.pick) ?? null; }
  move(by) {
    const rows = this.rows().filter((r) => r.key), at = rows.findIndex((r) => r.key === this.pick);
    if (rows.length) this.pick = rows[Math.max(0, Math.min(rows.length - 1, at < 0 ? 0 : at + by))].key;
  }
  nav(name) {
    const by = { j: 1, down: 1, k: -1, up: -1, g: -1e6, home: -1e6, G: 1e6, end: 1e6, pagedown: 10, pageup: -10 }[name];
    if (by) this.move(by);
    return Boolean(by);
  }
  // lines: [{ row, text }]. 고른 줄이 보이게 굴리고, 마우스가 누를 자리를 적어 둔다.
  list(rows, lines, h, offset) {
    const at = rows.findIndex((r) => r.key && r.key === this.pick), from = lines.findIndex((l) => l.row === at), to = lines.findLastIndex((l) => l.row === at);
    if (at >= 0 && from < this.top) this.top = from <= 1 ? 0 : from;
    if (at >= 0 && to >= this.top + h) this.top = to - h + 1;
    this.top = Math.max(0, Math.min(this.top, lines.length - h));
    const shown = lines.slice(this.top, this.top + h);
    this.hits = [...Array(offset).fill(null), ...shown.map((l) => (rows[l.row]?.key ? rows[l.row] : null))];
    return shown.map((l) => l.text);
  }
  finish(head, body, foot) {
    const w = this.width, room = Math.max(0, this.height - head.length - foot.length);
    return { rows: [...head, ...Array.from({ length: room }, (_, i) => body[i] ?? ""), ...foot].slice(0, this.height).map((l) => pad(l, w)), cursor: this.cursor };
  }
  foot(hints) {
    if (this.flash && this.flash.until > Date.now()) return wrapSpans([[this.flash.text, this.flash.style]], this.width - 2).slice(0, 4).map((l) => ` ${l}`);
    return hints.map((l) => paint(S.dim, fit(` ${l}`, this.width)));
  }
}

export class Sessions extends Panel {
  constructor({ store = null, dirs = () => [], seed = () => [], open = () => {}, create = () => {}, quit = () => {}, ...o } = {}) {
    super(o);
    Object.assign(this, { store, dirs, open, create, quit, panes: [], mid: null, chiefs: new Map(), rex: null, picker: null, trouble: "" });
    let s = {};
    try { s = JSON.parse(fs.readFileSync(store, "utf8")); } catch {}
    this.projects = s.projects ?? seed(); this.last = s.last ?? null;
  }
  // 프로젝트 줄이 그 프로젝트의 치프다. 같은 프로젝트의 다른 pi 는 그 아래에 들여 쓴다.
  rows() {
    const chiefs = new Set(this.chiefs.values()), rest = this.panes.filter((p) => !chiefs.has(p.block));
    const rows = this.projects.length ? [{ head: "프로젝트" }] : [], used = new Set();
    for (const dir of this.projects) {
      const name = path.basename(dir), block = this.chiefs.get(dir) ?? null, live = this.panes.find((p) => p.block === block);
      rows.push({ state: "idle", at: 0, ...live, type: "chief", key: `chief:${dir}`, pane: live?.key, rex: live?.rex ?? this.rex, dir, block, title: name });
      for (const p of rest) if (p.project === name && !used.has(p)) { used.add(p); rows.push({ ...p, dir, child: true }); }
    }
    const free = rest.filter((p) => !used.has(p));
    for (const name of [...new Set(free.map((p) => p.project))].sort((a, b) => a.localeCompare(b, "ko"))) rows.push({ head: name }, ...free.filter((p) => p.project === name));
    return rows;
  }
  add(dir) { if (!this.projects.includes(dir)) this.projects.push(dir); this.pick = `chief:${dir}`; this.save(); }
  choices() {
    const t = this.input.text.trim(), full = path.resolve(t.replace(/^~(?=\/|$)/, HOME));
    const typed = /^[~/]/.test(t) && fs.statSync(full, { throwIfNoEntry: false })?.isDirectory() ? [full] : [];
    return [...new Set([...typed, ...this.picker.dirs.filter((d) => tilde(d).toLowerCase().includes(t.toLowerCase()))])];
  }
  key(k) {
    if (k.name === "ctrl+c") return this.quit();
    if (this.picker) this.pickerKey(k);
    else if (k.name === "mouse") this.mouse(k);
    else {
      const name = k.name.length === 1 ? qwertyOf(k.name) ?? k.name : k.name, it = this.picked;
      if (this.nav(name)) { /* 옮겼다 */ }
      else if (name === "a" || (name === "n" && !it?.dir)) { this.input.clear(); this.picker = { at: 0, dirs: this.dirs().filter((d) => !this.projects.includes(d)) }; }
      else if (name === "n") this.create(it.dir);
      else if (name === "enter" || name === " ") { if (it) this.open(it); }
      else if (name === "q") return this.quit();
      else if (name === "x" && it?.type === "chief") {
        this.move(1); if (this.pick === it.key) this.move(-1);
        this.projects = this.projects.filter((d) => d !== it.dir); this.save();
        this.say(`${it.title} 을 목록에서 뺐다. 치프 대화는 남는다. a 로 다시 넣는다`, S.dim);
      } else if ((name === "J" || name === "K") && it?.type === "chief") {
        const i = this.projects.indexOf(it.dir), j = i + (name === "J" ? 1 : -1);
        if (this.projects[j]) { [this.projects[i], this.projects[j]] = [this.projects[j], this.projects[i]]; this.save(); }
      }
    }
    this.draw();
  }
  mouse(k) {
    if (k.btn === 64 || k.btn === 65) return this.move(k.btn === 64 ? -1 : 1);
    const it = k.btn === 0 && k.press ? this.hits[k.row - 1] : null;
    if (it) { this.pick = it.key; this.open(it); }
  }
  pickerKey(k) {
    const list = this.choices();
    if (k.name === "esc") this.picker = null;
    else if (k.name === "up" || k.name === "down") this.picker.at = Math.max(0, Math.min(list.length - 1, this.picker.at + (k.name === "up" ? -1 : 1)));
    else if (k.name === "enter") { const dir = list[this.picker.at]; if (dir) { this.picker = null; this.add(dir); this.open(this.picked); } }
    else if (this.input.key(k)) this.picker.at = 0;
  }
  save() {
    if (!this.store) return;
    fs.mkdirSync(path.dirname(this.store), { recursive: true });
    fs.writeFileSync(this.store, JSON.stringify({ projects: this.projects, last: this.last }, null, 1));
  }
  frame() {
    const w = this.width;
    this.cursor = null;
    if (this.picker) {
      const list = this.choices(), foot = this.foot(["↑↓ 고르기 · Enter 열기", "Esc 닫기"]), room = this.height - 4 - foot.length, from = Math.max(0, this.picker.at - room + 1);
      this.cursor = { row: 2, col: Math.min(w - 1, 3 + cols(this.input.text)) };
      const body = list.slice(from, from + room).map((d, i) => { const t = tilde(d), s = cols(t) > w - 2 ? `…${[...t].slice(-(w - 3)).join("")}` : t; return i + from === this.picker.at ? bgRow(this.bg.pick, ` ${s}`, w) : ` ${s}`; });
      return this.finish([paint(S.bold, " 프로젝트로 넣을 폴더"), "", ` ${paint(S.cyan, "❯")} ${this.input.text}`, ""], body.length ? body : [paint(S.dim, " 맞는 폴더가 없다")], foot);
    }
    const rows = this.rows(), lines = [];
    rows.forEach((r, i) => {
      if (r.head) { if (i) lines.push({ row: -1, text: "" }); lines.push({ row: i, text: paint(S.dim, fit(` ${r.head}`, w)) }); return; }
      const here = r.block && r.block === this.mid, away = r.block && r.rex !== this.rex, lead = r.child ? "  " : "";
      const tail = r.type === "chief" && !r.block ? "" : `${away ? "↗ " : ""}${age(r.at)}`, name = pad(r.title, w - cols(tail) - 5 - lead.length);
      const text = ` ${lead}${r.type === "chief" && !r.block ? paint(S.dim, "·") : DOT[r.state]} ${here || r.type === "chief" || r.state === "unread" || r.state === "ask" ? paint(S.bold, name) : name} ${paint(S.dim, tail)} `;
      lines.push({ row: i, text: r.key === this.pick ? bgRow(this.bg.pick, text, w) : here ? bgRow(this.bg.soft, text, w) : text });
    });
    const foot = [...(this.trouble ? [paint(S.red, fit(` 목록 오류: ${this.trouble}`, w))] : []), ...this.foot(["Enter 열기 · n 새 대화", "a 프로젝트 넣기 · x 빼기", "J/K 순서 · q 끄기"])];
    const head = [paint(S.bold, " 세션"), ""];
    return this.finish(head, rows.length ? this.list(rows, lines, this.height - head.length - foot.length, head.length) : [paint(S.dim, " a 로 프로젝트를 넣는다")], foot);
  }
}

export class Tasks extends Panel {
  constructor({ read = async () => "", ...o } = {}) { super(o); Object.assign(this, { read, cards: new Map(), trouble: new Map(), project: null, everything: false, fold: new Set(["done"]), searching: false, detail: null }); }
  rows() {
    const words = this.input.text.toLowerCase().split(/\s+/).filter(Boolean);
    const only = this.everything ? null : this.project?.queues;
    const all = [...this.cards.values()].flat().filter((c) => (!only || only.includes(c.queue)) && words.every((w) => `${c.title} ${c.ref} ${c.host}`.toLowerCase().includes(w)));
    return COLUMNS.flatMap(([id, name]) => {
      const list = all.filter((c) => c.column === id).sort((a, b) => b.at - a.at), open = words.length ? list.length > 0 : !this.fold.has(id), shown = id === "done" ? list.slice(0, DONE_MAX) : list;
      return [{ type: "column", key: `col:${id}`, id, name, count: list.length, open }, ...(open ? shown : []), ...(open && shown.length < list.length ? [{ head: `외 ${list.length - shown.length}장 · / 로 찾기` }] : [])];
    });
  }
  // 왼쪽에서 다른 프로젝트를 열면 보던 카드를 닫는다.
  focus(project) { if (project?.dir === this.project?.dir) return; this.project = project; this.everything = false; this.detail = null; this.top = 0; this.draw(); }
  async open(it) {
    if (it.type === "column") { if (!this.fold.delete(it.id)) this.fold.add(it.id); return; }
    const d = (this.detail = { card: it, text: "읽는 중", scroll: 0 });
    d.text = await this.read(it);
    this.draw();
  }
  key(k) {
    if (k.name === "mouse") this.mouse(k);
    else if (this.detail) this.detailKey(k);
    else if (this.searching) {
      if (k.name === "esc") { this.input.clear(); this.searching = false; }
      else if (k.name === "enter" || k.name === "down") { this.searching = false; this.pick = this.rows().find((r) => r.type === "card")?.key ?? this.pick; }
      else this.input.key(k);
    } else {
      const name = k.name.length === 1 ? qwertyOf(k.name) ?? k.name : k.name, it = this.picked;
      if (this.nav(name)) { /* 옮겼다 */ }
      else if (name === "/") this.searching = true;
      else if (name === "a") this.everything = !this.everything;
      else if (name === "esc") this.input.clear();
      else if ((name === "enter" || name === " ") && it) this.open(it);
    }
    this.draw();
  }
  detailKey(k) {
    const name = k.name.length === 1 ? qwertyOf(k.name) ?? k.name : k.name, page = this.height - 6;
    const by = { j: 1, down: 1, k: -1, up: -1, pagedown: page, " ": page, pageup: -page, g: -1e6, home: -1e6, G: 1e6, end: 1e6 }[name];
    if (by) this.scroll(by);
    else if (name === "esc" || name === "q" || name === "enter") this.detail = null;
  }
  scroll(by) { this.detail.scroll = Math.max(0, Math.min(this.scrollMax ?? 0, this.detail.scroll + by)); }
  mouse(k) {
    if (k.btn === 64 || k.btn === 65) return this.detail ? this.scroll(k.btn === 64 ? -3 : 3) : this.move(k.btn === 64 ? -1 : 1);
    if (k.btn !== 0 || !k.press) return;
    if (this.detail) { if (k.row === 1) this.detail = null; return; }
    const it = this.hits[k.row - 1];
    this.searching = it === "search";
    if (it?.key) { this.pick = it.key; this.open(it); }
  }
  frame() {
    const w = this.width;
    this.cursor = null;
    const bad = [...this.trouble].map(([h, why]) => paint(S.red, fit(` ${h} 큐 오류: ${why}`, w)));
    if (this.detail) {
      const { card, text } = this.detail, foot = this.foot(["↑↓ 넘기기 · Esc 목록"]), room = this.height - 2 - foot.length;
      const lines = [...markdown(text, w - 2), ...(card.note ? ["", paint(S.bold, "봇 의견"), ...markdown(card.note, w - 2)] : [])];
      this.scrollMax = Math.max(0, lines.length - room);
      const from = Math.min(this.detail.scroll, this.scrollMax);
      return this.finish([paint(S.bold, fit(` ‹ ${card.ref}${card.host === "local" ? "" : ` · ${card.host}`}`, w)), ""], lines.slice(from, from + room).map((l) => ` ${l}`), foot);
    }
    const rows = this.rows(), lines = [];
    rows.forEach((r, i) => {
      const mark = (t) => (r.key && r.key === this.pick && !this.searching ? bgRow(this.bg.pick, t, w) : t);
      if (r.head) return lines.push({ row: i, text: paint(S.dim, `   ${r.head}`) });
      if (r.type === "column") { if (i) lines.push({ row: -1, text: "" }); return lines.push({ row: i, text: mark(` ${MARK[r.id]} ${paint(S.bold, r.name)} ${paint(S.dim, `${r.count}${r.open || !r.count ? "" : " ▸"}`)}`) }); }
      const t = wrapSpans([[r.title, ""]], w - 5);
      (t.length > 2 ? [t[0], fit(`${t[1]} ${t[2]}`, w - 5)] : t).forEach((x) => lines.push({ row: i, text: mark(`   ${x}`) }));
      const kind = r.column === "review" ? (r.kind === "question" ? "질문 · " : "결과 · ") : "";
      lines.push({ row: i, text: mark(`   ${paint(S.dim, fit(`${kind}${r.ref}${r.host === "local" ? "" : ` · ${r.host}`} · ${age(r.at)}`, w - 5))}`) });
    });
    if (this.searching) this.cursor = { row: 1, col: Math.min(w - 1, 3 + cols(this.input.text)) };
    const box = this.searching || this.input.text ? `/ ${this.input.text}` : paint(S.dim, "/ 작업 검색");
    const head = [`${paint(S.bold, " 작업")} ${paint(S.dim, fit(this.project && !this.everything ? this.project.name : "모든 프로젝트", w - 6))}`, bgRow(this.bg.soft, ` ${box}`, w), ""], foot = [...bad, ...this.foot([this.searching ? "Enter 결과로 · Esc 지우기" : `Enter 열기·접기 · / 검색${this.project ? ` · a ${this.everything ? "이 프로젝트만" : "모두"}` : ""}`])];
    const body = this.list(rows, lines, this.height - head.length - foot.length, head.length);
    this.hits[1] = "search";
    return this.finish(head, body, foot);
  }
}
