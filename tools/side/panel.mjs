// 데스크 화면. 키 처리와 그리기만 한다. 터미널은 side.mjs, 카드와 pi 는 cards.mjs 가 맡는다.
import { qwertyOf } from "../q/tui.mjs";
import { S, paint, pad, fit, cols, ground, look, wrapSpans, Editor } from "./text.mjs";
import { oneLine } from "./cards.mjs";

export const COLUMNS = [["review", "확인할 것"], ["progress", "하는 중"], ["done", "끝남"]];
// 주인을 기다리는 카드가 위다. 묻는 카드끼리는 오래 기다린 것이 먼저다.
const RANK = { ask: 0, error: 1 }, rank = (c) => RANK[c.state] ?? 2;
const ORDER = { review: (a, b) => rank(a) - rank(b) || (rank(a) ? b.at - a.at : a.at - b.at), progress: (a, b) => a.created - b.created, done: (a, b) => b.at - a.at };
const DONE_MAX = 20;
export const columnOf = (state) => (state === "done" ? "done" : state === "working" ? "progress" : "review");
export const age = (at, now = Date.now()) => { const m = Math.floor(Math.max(0, now - at) / 60000); return !at ? "" : m < 1 ? "방금" : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : `${Math.floor(m / 1440)}일 전`; };
export const took = (at, now = Date.now()) => { const m = Math.floor(Math.max(0, now - at) / 60000); return m < 1 ? "방금 시작" : m < 60 ? `${m}분째` : `${Math.floor(m / 60)}시간 ${m % 60}분째`; };
const plain = (s) => oneLine(String(s).split("\n").map((l) => l.replace(/^[#>\s*-]+/, "").replace(/\*\*|`/g, "")).find((l) => l.trim()) ?? "");

export class Panel {
  // io: { open(card), finish(card), create(text), leave(), url(u), quit() }
  constructor({ width = 54, height = 40, name = "", io = {}, draw = () => {} } = {}) {
    Object.assign(this, { width, height, name, io, draw, cards: [], fold: new Set(["done"]), pick: null, top: 0, hits: [], search: new Editor(), searching: false, making: null, sure: null, flash: null, look: { pick: "", ask: S.yellow } });
  }
  say(text, style = S.yellow, ms = 5000) { this.flash = { text, style, until: Date.now() + ms }; this.draw(); setTimeout(() => this.draw(), ms + 20).unref(); }
  // 새로 읽은 카드. 휠로 비운 선택은 그대로 둔다. 다시 고르면 화면이 그 카드로 튄다.
  set(cards) {
    const first = !this.cards.length;
    this.cards = cards;
    if (this.pick ? this.pick[0] !== "#" && !this.find(this.pick) : first) { this.pick = null; this.move(0); }
  }
  find(id) { return this.cards.find((c) => c.id === id) ?? null; }
  rows() {
    const words = this.search.text.toLowerCase().split(/\s+/).filter(Boolean), hit = this.cards.filter((c) => words.every((w) => `${c.title} ${c.prompt ?? ""}`.toLowerCase().includes(w)));
    return COLUMNS.flatMap(([id, name]) => {
      // 하는 중은 띄운 순서를 지킨다. 상태가 바뀔 때마다 자리가 뛰면 고르던 것을 놓친다.
      const list = hit.filter((c) => columnOf(c.state) === id).sort(ORDER[id]), open = list.length > 0 && (words.length > 0 || !this.fold.has(id)), shown = id === "done" ? list.slice(0, DONE_MAX) : list;
      return [{ section: id, key: `#${id}`, name, count: list.length, open }, ...(open ? shown.map((card) => ({ card, key: card.id })) : []), ...(shown.length < list.length && open ? [{ more: list.length - shown.length }] : [])];
    });
  }
  move(by) {
    const rows = this.rows().filter((r) => r.key && (r.card || r.count)), at = rows.findIndex((r) => r.key === this.pick);
    if (rows.length) this.pick = rows[at < 0 ? Math.max(0, rows.findIndex((r) => r.card)) : Math.max(0, Math.min(rows.length - 1, at + by))].key;
  }
  sub(c) {
    if (c.state === "working") return [[c.now, S.dim]];
    if (c.state === "ask") return [[`? ${plain(c.message) || "묻고 있습니다"}`, this.look.ask]];
    if (c.state === "error") return [[`✗ ${plain(c.message) || "오류로 멈췄습니다"}`, S.red]];
    if (c.state === "off") return [[`꺼짐 · ${plain(c.said) || "Enter 로 이어서 열기"}`, S.dim]];
    return [[plain(c.said) || "답을 마쳤습니다", S.dim]];
  }
  // 상자 없이 띠, 제목, 둘째 줄로 그린다. 고른 카드만 제목과 답을 더 펼친다.
  item(c, on) {
    const w = this.width - 3, hot = c.state === "ask" ? this.look.ask : c.state === "error" ? S.red : "", bar = paint(hot || (on ? S.blue : ""), hot || on ? "▌" : " ");
    const style = on && !this.look.pick ? S.bold + S.blue : on || hot ? S.bold : c.state === "done" ? S.dim : "";
    const clip = (spans, room, max) => { const l = wrapSpans(spans, room); return l.length > max ? [...l.slice(0, max - 1), fit(`${l[max - 1]}${paint(spans.at(-1)[1], "…")}`, room)] : l; };
    const pr = c.pr ? `#${c.pr.split("/").pop()}` : "", when = c.state === "working" ? took(c.at) : age(c.at), tail = [pr && paint(S.blue, pr), when && paint(S.dim, when)].filter(Boolean).join(" "), room = Math.max(8, w - (tail ? cols(tail) + 2 : 0));
    const row = (text, end = "") => {
      const left = this.width - 1 - cols(end), line = `${pad(`${bar} ${text}`, left)}${end} `;
      return { key: c.id, url: end && pr ? [left + 1, left + cols(pr), c.pr] : undefined, text: on ? ground(this.look.pick, pad(line, this.width)) : line };
    };
    // 끝난 카드는 한 줄이다.
    if (c.state === "done") return clip([[c.title, style]], room, on ? 3 : 1).map((t, i) => row(t, i ? "" : tail));
    // 하는 중은 자주 바뀌므로 고른 때도 한 줄로 고정해 판이 출렁이지 않게 한다.
    return [...clip([[c.title, style]], w, on ? 3 : 1).map((t) => row(t)), ...clip(this.sub(c), room, c.state === "working" ? 1 : on ? 4 : hot ? 2 : 1).map((t, i) => row(t, i ? "" : tail))];
  }
  foot() {
    const w = this.width;
    if (this.flash && this.flash.until > Date.now()) return wrapSpans([[this.flash.text, this.flash.style]], w - 3).slice(0, 4).map((l) => `  ${l}`);
    const hint = this.making ? "Enter 맡기기 · Shift+Enter 줄바꿈 · Esc 그만" : this.searching ? "Enter 결과로 · Esc 지우기" : "→ 열기 · ← 치프로 · n 맡기기 · x 끝내기 · / 찾기";
    return [paint(S.dim, fit(`  ${hint}`, w))];
  }
  frame() {
    const w = this.width, lines = [];
    this.cursor = null;
    for (const r of this.rows()) {
      if (r.card) { if (lines.at(-1)?.key?.[0] !== "#" && r.card.state !== "done") lines.push({ text: "" }); lines.push(...this.item(r.card, r.key === this.pick)); continue; }
      if (r.more) { lines.push({ text: paint(S.dim, `  외 ${r.more}개 · / 로 찾기`) }); continue; }
      if (lines.length) lines.push({ text: "" });
      const on = r.key === this.pick;
      const name = `${paint(on ? S.blue : "", on ? "▌" : " ")} ${paint(S.bold + (on ? S.blue : ""), r.name)}${paint(S.dim, `${r.count ? ` ${r.count}` : ""}${r.count && !r.open ? " ▸" : ""}`)}`;
      lines.push({ key: r.key, text: `${name}${paint(S.dim, ` ${"─".repeat(Math.max(0, w - cols(name) - 2))}`)}` });
    }
    if (!this.cards.length) lines.splice(0, lines.length, { text: paint(S.dim, "  맡긴 일이 없습니다") }, { text: "" }, ...wrapSpans([["왼쪽 pi 에게 나눠 맡기라고 하거나 n 으로 직접 맡깁니다", S.dim]], w - 3).map((l) => ({ text: `  ${l}` })));
    const head = [`  ${paint(S.bold, "데스크")} ${paint(S.dim, fit(this.name, w - 11))}`, this.searching || this.search.text ? `  ${paint(S.blue, "/")} ${this.search.text}` : ""], input = [];
    if (this.searching) this.cursor = { row: 1, col: Math.min(w - 1, 4 + this.search.layout(1e4).col) };
    const foot = this.foot();
    let caret = null;
    if (this.making) {
      const l = this.making.layout(w - 3), max = Math.max(1, Math.min(8, this.height - 12)), from = Math.max(0, Math.min(l.row - max + 1, l.lines.length - max));
      input.push(` ${paint(S.blue, "─".repeat(w - 2))}`, ...(this.making.text ? l.lines.slice(from, from + max).map((t) => ` ${t}`) : [paint(S.dim, "  맡길 일을 적어 주세요")]), ` ${paint(S.blue, "─".repeat(w - 2))}`);
      caret = [1 + l.row - from, 1 + l.col];
    }
    const room = Math.max(0, this.height - head.length - input.length - foot.length), a = lines.findIndex((l) => l.key && l.key === this.pick), b = lines.findLastIndex((l) => l.key && l.key === this.pick);
    if (a >= 0 && a < this.top) this.top = a <= 2 ? 0 : a;
    if (b >= this.top + room) this.top = b - room + 1;
    this.top = Math.max(0, Math.min(this.top, lines.length - room));
    const shown = lines.slice(this.top, this.top + room);
    this.hits = [null, null, ...shown];
    if (caret) this.cursor = { row: head.length + room + caret[0], col: caret[1] };
    const rows = [...head, ...shown.map((l) => l.text), ...Array(room - shown.length).fill(""), ...input, ...foot].slice(0, this.height);
    return { rows: rows.map((l) => pad(l, w)), cursor: this.cursor };
  }

  // ---------- 키 ----------
  key(k) {
    if (k.name === "osc") this.look = look(k.reply) ?? this.look;
    else if (k.name === "mouse") this.mouse(k);
    else if (k.name === "ctrl+c") return this.making ? ((this.making = null), this.draw()) : this.io.quit?.();
    else if (this.making) this.makeKey(k);
    else if (this.searching) this.searchKey(k);
    else this.listKey(k.name.length === 1 ? qwertyOf(k.name) ?? k.name : k.name);
    this.draw();
  }
  listKey(n) {
    const by = { j: 1, down: 1, k: -1, up: -1, g: -1e6, home: -1e6, G: 1e6, end: 1e6, pagedown: 5, pageup: -5 }[n], c = this.find(this.pick);
    if (n !== "x") this.sure = null;
    if (by) this.move(by);
    else if (n === "enter" || n === " " || n === "right") this.activate(this.pick);
    else if (n === "left") this.io.leave?.();
    else if (n === "/") this.searching = true;
    else if (n === "n") this.making = new Editor();
    else if (n === "esc") this.search.set("");
    else if (n === "p" && c?.pr) this.io.url?.(c.pr);
    else if (n === "x" && c && c.state !== "done") {
      if (["working", "ask"].includes(c.state) && this.sure !== c.id) { this.sure = c.id; return this.say(c.state === "ask" ? "묻고 있는 일입니다. x 를 한 번 더 누르면 닫습니다" : "일하는 중입니다. x 를 한 번 더 누르면 멈추고 닫습니다"); }
      this.sure = null; this.io.finish?.(c);
    } else if (n === "q") this.io.quit?.();
  }
  activate(key) {
    if (!key) return this.move(0);
    if (key[0] === "#") { const id = key.slice(1); if (!this.fold.delete(id)) this.fold.add(id); } else { const c = this.find(key); if (c) this.io.open?.(c); }
  }
  searchKey(k) {
    if (k.name === "esc") { this.search.set(""); this.searching = false; }
    else if (k.name === "enter" || k.name === "down") { this.searching = false; this.pick = this.rows().find((r) => r.card)?.key ?? this.pick; }
    else if (k.text != null) this.search.insert(oneLine(k.text) || " ");
    else this.search.key(k.name);
  }
  makeKey(k) {
    const e = this.making;
    if (k.name === "esc") this.making = null;
    else if (k.name === "enter") { const t = e.text.trim(); if (t) { this.making = null; this.io.create?.(t); } }
    else if (["shift+enter", "alt+enter", "ctrl+j"].includes(k.name)) e.insert("\n");
    else if (k.text != null) e.insert(k.text);
    else e.key(k.name, this.width - 3);
  }
  mouse(k) {
    if (k.btn === 64 || k.btn === 65) { this.pick = null; this.top = Math.max(0, this.top + (k.btn === 64 ? -3 : 3)); return; }
    const h = k.btn === 0 && k.press ? this.hits[k.row - 1] : null;
    if (!h?.key) return;
    if (h.url && k.col >= h.url[0] && k.col <= h.url[1]) return this.io.url?.(h.url[2]);
    this.pick = h.key; this.activate(h.key);
  }
}
