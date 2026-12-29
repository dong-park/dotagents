// 작업판 화면. 키 처리와 그리기만 한다. 터미널은 side.mjs, 재료는 sources.mjs 가 맡는다.
import { qwertyOf } from "../q/tui.mjs";
import { S, paint, pad, fit, cols, bgRow, markdown, wrapSpans, oneLine, Editor } from "./text.mjs";
import { COLUMNS } from "./sources.mjs";

const MARK = { review: paint(S.green, "◑"), progress: paint(S.yellow, "◔"), queued: paint(S.dim, "○"), done: paint(S.mag, "✓") };
const DONE_MAX = 20, UNDO_MS = 5000;
export const age = (at, now = Date.now()) => { const m = Math.floor(Math.max(0, now - at) / 60000); return !at ? "" : m < 1 ? "방금" : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : `${Math.floor(m / 1440)}일 전`; };
export const took = (at, now = Date.now()) => { const m = Math.floor(Math.max(0, now - at) / 60000); return !at ? "" : m < 1 ? "방금 시작" : m < 60 ? `${m}분째` : `${Math.floor(m / 60)}시간 ${m % 60}분째`; };
const hhmm = (t) => { const d = new Date(t); return Number.isNaN(+d) ? "     " : `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const prName = (url) => `PR #${url.split("/").pop()}`;
const command = (k) => (k.name.length === 1 ? qwertyOf(k.name) ?? k.name : k.name);

export class Panel {
  // io: { text(card), worker(session), send(card, act, text), open(card), url(u), quit() }
  constructor({ width = 54, height = 40, name = "", io = {}, draw = () => {} } = {}) {
    Object.assign(this, { width, height, name, io, draw, light: false, cards: new Map(), trouble: new Map(), fold: new Set(["done"]), pick: null, top: 0, hits: [], search: new Editor(), searching: false, card: null, pending: null, flash: null });
  }
  get bg() { return this.light ? { pick: "\x1b[48;5;189m", soft: "\x1b[48;5;254m" } : { pick: "\x1b[48;5;24m", soft: "\x1b[48;5;236m" }; }
  say(text, style = S.yellow, ms = 5000) { this.flash = { text, style, until: Date.now() + ms }; this.draw(); setTimeout(() => this.draw(), ms + 20).unref(); }
  get all() { return [...this.cards.values()].flat(); }
  find(key) { return this.all.find((c) => c.key === key) ?? null; }

  // ---------- 목록 ----------
  rows() {
    const words = this.search.text.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = this.all.filter((c) => words.every((w) => `${c.title} ${c.ref}`.toLowerCase().includes(w)));
    return COLUMNS.flatMap(([id, name]) => {
      const list = hit.filter((c) => c.column === id).sort((a, b) => (id === "queued" ? Number(a.id) - Number(b.id) : b.at - a.at)), open = list.length > 0 && (words.length > 0 || !this.fold.has(id)), shown = id === "done" ? list.slice(0, DONE_MAX) : list;
      return [{ section: id, key: `#${id}`, name, count: list.length, open }, ...(open ? shown.map((card) => ({ card, key: card.key })) : []), ...(open && shown.length < list.length ? [{ more: list.length - shown.length }] : [])];
    });
  }
  move(by) {
    const rows = this.rows().filter((r) => r.key && (r.card || r.count)), at = rows.findIndex((r) => r.key === this.pick);
    if (rows.length) this.pick = rows[at < 0 ? Math.max(0, rows.findIndex((r) => r.card)) : Math.max(0, Math.min(rows.length - 1, at + by))].key;
  }
  chips(c) {
    const out = [];
    if (c.column === "review") out.push(c.kind === "question" ? { text: "[답하기]", style: S.green } : { text: "[결과 보기]", style: S.blue });
    if (c.pr) out.push({ text: `[${prName(c.pr)}]`, style: S.dim, url: c.pr });
    return out;
  }
  sub(c) {
    if (c.column === "progress") return [["▶ ", S.yellow], [[took(c.since), c.host === "local" ? this.io.worker?.(c.session)?.now : ""].filter(Boolean).join(" · ") || "일하는 중", S.dim]];
    if (c.column === "queued") {
      const wait = c.prereq.filter((id) => this.find(`${c.host}/${c.queue}/${id}`)?.column !== "done");
      return [[wait.length ? `${wait.join(", ")}번이 끝나면 시작` : "곧 시작", S.dim]];
    }
    if (c.column === "done") return [[age(c.at), S.dim]];
    return [[oneLine(c.questions[0]?.prompt || c.summary.split(/\n| - /).map((l) => l.replace(/^[#\s*-]+/, "")).find(Boolean) || ""), S.dim]];
  }
  box(c, on) {
    const w = this.width - 4, line = on ? S.blue : S.dim, out = [];
    const row = (text, url) => out.push({ key: c.key, text: ` ${paint(line, "│")} ${pad(text, w - 2)} ${paint(line, "│")}`, url });
    out.push({ key: c.key, text: ` ${paint(line, `╭${"─".repeat(w)}╮`)}` });
    const title = wrapSpans([[c.title, on ? S.bold : ""]], w - 2);
    (title.length > 2 ? [title[0], fit(`${title[1]} ${title[2]}`, w - 2)] : title).forEach((t) => row(t));
    const sub = this.sub(c), chars = sub.map(([t, s]) => paint(s, t)).join("");
    if (cols(chars)) row(fit(chars, w - 2));
    const chips = this.chips(c);
    if (chips.length || c.host !== "local") {
      let x = 3; const url = [];
      const text = [...chips, ...(c.host === "local" ? [] : [{ text: c.host, style: S.dim }])].map((k) => { if (k.url) url.push([x + 1, x + cols(k.text), k.url]); x += cols(k.text) + 2; return paint(k.style, k.text); }).join("  ");
      row(fit(text, w - 2), url);
    }
    out.push({ key: c.key, text: ` ${paint(line, `╰${"─".repeat(w)}╯`)}` });
    return out;
  }
  listFrame() {
    const w = this.width, lines = [];
    for (const r of this.rows()) {
      if (r.card) { lines.push(...this.box(r.card, r.key === this.pick)); continue; }
      if (r.more) { lines.push({ text: paint(S.dim, `   외 ${r.more}개 · / 로 찾기`) }); continue; }
      if (lines.length) lines.push({ text: "" });
      const text = ` ${MARK[r.section]} ${paint(S.bold, r.name)} ${paint(S.dim, `${r.count || ""}${r.count && !r.open ? " ▸" : ""}`)}`;
      lines.push({ key: r.key, text: r.key === this.pick ? bgRow(this.bg.pick, text, w) : text });
    }
    const find = this.searching || this.search.text, head = [` ${paint(S.bold, "작업")} ${paint(S.dim, fit(this.name, w - 8))}`, find ? ` ${paint(S.blue, "/")} ${this.search.text}` : ""];
    if (this.searching) this.cursor = { row: 1, col: Math.min(w - 1, 3 + this.search.layout(1e4).col) };
    const foot = this.foot(this.searching ? ["Enter 결과로 · Esc 지우기"] : ["↑↓ 고르기 · Enter 열기 · / 찾기 · q 닫기"]);
    const room = this.height - head.length - foot.length, a = lines.findIndex((l) => l.key && l.key === this.pick), b = lines.findLastIndex((l) => l.key && l.key === this.pick);
    if (a >= 0 && a < this.top) this.top = a <= 2 ? 0 : a;
    if (b >= this.top + room) this.top = b - room + 1;
    this.top = Math.max(0, Math.min(this.top, lines.length - room));
    const shown = lines.slice(this.top, this.top + room);
    this.hits = [...head.map(() => null), ...shown];
    return [...head, ...shown.map((l) => l.text), ...Array(Math.max(0, room - shown.length)).fill(""), ...foot];
  }
  foot(hints) {
    const bad = [...this.trouble].map(([h, why]) => paint(S.red, fit(` ${h === "local" ? "이 기기" : h} 큐 오류: ${why}`, this.width)));
    if (this.pending) return [...bad, ` ${paint(S.yellow, `${Math.max(1, Math.ceil((this.pending.until - Date.now()) / 1000))}초 뒤 보냅니다`)} ${paint(S.dim, "· u 되돌리기")}`];
    if (this.flash && this.flash.until > Date.now()) return [...bad, ...wrapSpans([[this.flash.text, this.flash.style]], this.width - 2).slice(0, 4).map((l) => ` ${l}`)];
    return [...bad, ...hints.map((h) => paint(S.dim, fit(` ${h}`, this.width)))];
  }

  // ---------- 카드 하나 ----------
  // 답할 것: 질문마다 선택지 + 직접 쓰기. 결과 카드는 끝내기와 다시 맡기기다.
  stepsOf(c) {
    if (c.column !== "review") return [];
    if (c.kind === "question" && c.questions.length) return c.questions.map((q) => ({ label: q.label, prompt: q.prompt || q.label, options: [...(q.options ?? []).map((o) => ({ ...o, rec: o.rec || c.picks[q.label] === o.key })), { label: "직접 쓰기", desc: "아래에 답을 적습니다", write: true }] }));
    return [{ prompt: "어떻게 할까요?", options: [{ label: "확인하고 끝내기", desc: "끝난 일로 옮깁니다. PR 은 합치지 않습니다", ok: true }, { label: "다시 맡기기", desc: "고칠 점을 아래에 적습니다", write: true }] }];
  }
  async openCard(key, draft = null) {
    const c = this.find(key);
    if (!c) return;
    const steps = this.stepsOf(c), first = (s) => Math.max(0, s.options.findIndex((o) => o.rec));
    this.pick = key;
    const d = (this.card = draft ?? { key, step: 0, picks: steps.map(first), text: new Editor(), typing: !steps.length && ["progress", "done"].includes(c.column), full: false, scroll: 0, body: null });
    this.draw();
    d.body ??= await this.io.text?.(c) ?? "";
    this.draw();
  }
  submit() {
    const d = this.card, c = this.find(d.key), steps = this.stepsOf(c), text = d.text.text.trim();
    if (!steps.length) { if (!["progress", "done"].includes(c.column)) return; if (!text) return this.say("일꾼에게 할 말을 적어 주세요"); return this.queue(c, "say", text); }
    const cur = steps[d.step].options[d.picks[d.step]];
    if (cur.write && !text) { d.typing = true; return this.say(cur.label === "다시 맡기기" ? "고칠 점을 적어 주세요" : "답을 적어 주세요"); }
    if (d.step < steps.length - 1) { d.step++; d.typing = false; d.scroll = 0; return; }
    const chosen = steps.map((s, i) => [s, s.options[d.picks[i]]]);
    if (chosen[0][1].ok) return this.queue(c, "ok", text);
    const body = [...chosen.filter(([s, o]) => s.label && !o.write).map(([s, o]) => `- ${s.label}: ${o.key} · ${o.label}`), text].filter(Boolean).join("\n");
    this.queue(c, chosen.some(([, o]) => o.end) ? "ok" : "say", body);
  }
  // 큐에 들어간 답은 되돌릴 수 없다. 5초 들고 있다가 보낸다.
  queue(c, act, text) {
    this.flush();
    const job = { card: c, act, text, draft: this.card, until: Date.now() + UNDO_MS };
    job.timer = setTimeout(() => this.flush(), UNDO_MS);
    this.pending = job; this.card = null;
  }
  flush() {
    const job = this.pending;
    if (!job) return null;
    clearTimeout(job.timer); this.pending = null;
    const done = Promise.resolve(this.io.send?.(job.card, job.act, job.text)).then((r) => {
      if (r?.ok === false) { this.say(`보내지 못했습니다: ${r.why}`, S.red, 10000); if (!this.card) this.openCard(job.card.key, job.draft); } else this.say("보냈습니다", S.green, 2500);
    });
    this.draw();
    return done;
  }
  undo() { const job = this.pending; if (!job) return; clearTimeout(job.timer); this.pending = null; this.openCard(job.card.key, job.draft); }

  cardFrame() {
    const d = this.card, c = this.find(d.key), w = this.width, tw = w - 2, steps = c ? this.stepsOf(c) : [];
    if (!c) { this.card = null; return this.listFrame(); }
    const kind = c.column === "progress" ? paint(S.yellow, "▶ 하는 중") : c.column === "queued" ? paint(S.dim, "○ 할 일") : c.column === "done" ? paint(S.mag, "✓ 끝남") : c.kind === "question" ? paint(S.green, "질문") : paint(S.blue, "결과");
    const top = [paint(S.dim, "‹ 작업"), "", ...wrapSpans([[c.title, S.bold]], tw), `${kind} ${paint(S.dim, `· ${c.ref}${c.host === "local" ? "" : ` · ${c.host}`}${[c.column === "progress" ? took(c.since) : age(c.at)].filter(Boolean).map((t) => ` · ${t}`).join("")}`)}`, ...(c.pr ? [paint(S.dim, prName(c.pr))] : []), ""];
    const mid = [];
    if (d.full || c.host !== "local" && c.column === "progress") mid.push(...markdown(d.body ?? "읽는 중", tw));
    else if (c.column === "progress") mid.push(...this.workerLines(c, tw));
    else {
      const lead = this.io.lead?.(d.body ?? "", c.column === "done" ? "result" : c.kind) || (c.kind === "question" ? "" : c.summary);
      if (lead) { const l = markdown(lead, tw); mid.push(...(steps.length && l.length > 14 ? [...l.slice(0, 13), paint(S.dim, `… v 로 전문 보기`)] : l), ""); }
      if (c.note) mid.push(...[paint(S.bold, "검토 의견"), ...markdown(c.note, tw - 2)].map((l) => bgRow(this.bg.soft, ` ${l}`, tw)), "");
    }
    const ask = [], step = steps[d.step];
    if (step && !d.full) {
      ask.push(...wrapSpans([[`${steps.length > 1 ? `${d.step + 1}/${steps.length} ` : ""}${step.prompt}`, S.bold]], tw), "");
      step.options.forEach((o, i) => {
        const on = i === d.picks[d.step];
        wrapSpans([[`${on ? "❯" : " "} ${i + 1}. ${o.label}`, on ? S.blue : ""], ...(o.rec ? [[" 추천", S.green]] : [])], tw).forEach((l) => ask.push({ opt: i, text: on ? bgRow(this.bg.pick, ` ${l}`, w).replace(/^(\x1b\[[0-9;]*m) /, "$1") : l }));
        if (o.desc) wrapSpans([[o.desc, S.dim]], tw - 5).forEach((l) => ask.push({ opt: i, text: `     ${l}` }));
      });
      ask.push("");
    }
    const say = !d.full && (steps.length > 0 || ["progress", "done"].includes(c.column)), input = [];
    let caret = null;
    if (say) {
      const l = d.text.layout(tw - 1), max = Math.max(1, Math.min(6, this.height - 20)), from = Math.max(0, Math.min(l.row - max + 1, l.lines.length - max)), hint = steps.length ? "덧붙일 말 · Tab" : "일꾼에게 말하기";
      input.push(paint(d.typing ? S.blue : S.dim, "─".repeat(tw)), ...(d.text.text ? l.lines.slice(from, from + max) : [`${d.typing ? " " : ""}${paint(S.dim, hint)}`]), paint(d.typing ? S.blue : S.dim, "─".repeat(tw)));
      if (d.typing) caret = [1 + l.row - from, l.col];
    }
    const foot = this.foot(this.hints(c, d, steps)), room = this.height - foot.length - input.length;
    const text = [...top, ...mid, ...ask], over = Math.max(0, text.length - room);
    this.scrollMax = over;
    // 선택지가 있으면 고른 것이 늘 보이게 아래부터 맞추고, 사용자가 굴리면 그 자리를 따른다.
    const sel = text.findLastIndex((l) => l?.opt === d.picks[d.step]);
    if (step && !d.moved) d.scroll = sel >= room ? Math.min(over, sel - room + 2) : 0;
    d.scroll = Math.max(0, Math.min(d.scroll, over));
    const shown = text.slice(d.scroll, d.scroll + room);
    this.hits = shown.map((l) => (l?.opt != null ? { opt: l.opt } : null));
    if (d.scroll === 0) this.hits[0] = { back: true };
    const body = shown.map((l) => ` ${l?.text ?? l}`);
    if (over > d.scroll && !step) body[room - 1] = paint(S.dim, ` ↓ ${over - d.scroll}줄 더 · PgDn`);
    while (body.length < room) body.push("");
    if (caret) this.cursor = { row: room + caret[0], col: 1 + caret[1] };
    return [...body, ...input.map((l) => ` ${l}`), ...foot];
  }
  hints(c, d, steps) {
    if (d.full) return ["↑↓ 넘기기 · v 접기 · Esc 목록"];
    const open = "Ctrl+O 일꾼 열기";
    if (d.typing) return steps.length ? ["Enter 보내기 · Shift+Enter 줄바꿈 · Tab 고르기"] : [`Enter 보내기 · ${open} · Esc 목록`, ...(c.column === "progress" ? ["일꾼은 하던 일을 마친 뒤 읽습니다"] : [])];
    if (steps.length) return [`1~${steps[d.step].options.length} 고르기 · Enter ${d.step < steps.length - 1 ? "다음" : "보내기"} · Tab 덧붙이기`, `v 전문${c.pr ? " · p PR" : ""} · ${open} · Esc 목록`];
    return [`↑↓ 넘기기 · v 전문 · Esc 목록`];
  }
  workerLines(c, w) {
    const k = this.io.worker?.(c.session);
    if (!k) return [paint(S.dim, "일꾼이 아직 첫 기록을 남기지 않았습니다")];
    const out = [paint(S.bold, "지금"), ...wrapSpans([[k.now, ""]], w).slice(0, 4), "", `${paint(S.bold, "한 일")} ${paint(S.dim, String(k.steps.length))}`], n = Math.max(4, Math.min(10, this.height - 30));
    if (k.steps.length > n) out.push(paint(S.dim, `  앞에 ${k.steps.length - n}개 더`));
    for (const s of k.steps.slice(-n)) out.push(`${s.error ? paint(S.red, "✗") : s.done ? paint(S.green, "✓") : paint(S.yellow, "▶")} ${paint(S.dim, hhmm(s.at))} ${fit(s.text, w - 8)}`);
    if (k.changed.length) {
      out.push("", `${paint(S.bold, "고친 파일")} ${paint(S.dim, String(k.changed.length))}`);
      for (const f of k.changed.slice(-6)) { const n2 = `${paint(S.green, `+${f.add}`)} ${paint(S.red, `-${f.del}`)}`; out.push(`${pad(f.path, w - cols(n2) - 1)} ${n2}`); }
    }
    return [...out, ""];
  }

  // ---------- 키 ----------
  key(k) {
    if (k.name === "mouse") this.mouse(k);
    else if (k.name === "ctrl+c") return this.io.quit?.();
    else if (this.card) this.cardKey(k);
    else if (this.searching) this.searchKey(k);
    else this.listKey(command(k));
    this.draw();
  }
  listKey(n) {
    const by = { j: 1, down: 1, k: -1, up: -1, g: -1e6, home: -1e6, G: 1e6, end: 1e6, pagedown: 5, pageup: -5 }[n];
    if (by) return this.move(by);
    if (n === "enter" || n === " " || n === "right") return this.activate(this.pick);
    if (n === "/") { this.searching = true; return; }
    if (n === "u") return this.undo();
    if (n === "esc") { this.search.set(""); return; }
    if (n === "p") { const c = this.find(this.pick); if (c?.pr) this.io.url?.(c.pr); return; }
    if (n === "q") this.io.quit?.();
  }
  activate(key) {
    if (!key) return this.move(0);
    if (key[0] === "#") { const id = key.slice(1); if (!this.fold.delete(id)) this.fold.add(id); } else this.openCard(key);
  }
  searchKey(k) {
    if (k.name === "esc") { this.search.set(""); this.searching = false; }
    else if (k.name === "enter" || k.name === "down") { this.searching = false; this.pick = this.rows().find((r) => r.card)?.key ?? this.pick; }
    else if (k.text != null) this.search.insert(oneLine(k.text) || " ");
    else this.search.key(k.name);
  }
  cardKey(k) {
    const d = this.card, c = this.find(d.key), steps = c ? this.stepsOf(c) : [];
    if (k.name === "ctrl+o") { Promise.resolve(this.io.open?.(c)).then((why) => why && this.say(why)); return; }
    if (k.name === "pageup" || k.name === "pagedown") return this.scroll(k.name === "pageup" ? 6 - this.height : this.height - 6);
    if (d.typing && !d.full) {
      if (k.name === "enter") return this.submit();
      if (["shift+enter", "alt+enter", "ctrl+j"].includes(k.name)) return d.text.insert("\n");
      if (k.name === "esc" && !steps.length) { this.card = null; return; }
      if (k.name === "esc" || k.name === "tab" || k.name === "shift+tab") { if (steps.length) d.typing = false; return; }
      if (k.text != null) return d.text.insert(k.text);
      return void d.text.key(k.name, this.width - 3);
    }
    const n = command(k), step = steps[d.step];
    if (n === "esc" && d.full) d.full = false;
    else if ((n === "esc" || n === "left") && d.step > 0) { d.step--; d.moved = false; }
    else if (n === "esc" || n === "left" || n === "q") this.card = null;
    else if (n === "v") { d.full = !d.full; d.scroll = 0; d.moved = d.full; }
    else if (n === "p" && c.pr) this.io.url?.(c.pr);
    else if (!step || d.full) { const by = { j: 1, down: 1, k: -1, up: -1, " ": this.height - 6, g: -1e6, G: 1e6 }[n]; if (by) this.scroll(by); }
    else if (n === "tab") d.typing = true;
    else if (n === "down" || n === "j" || n === "up" || n === "k") { const len = step.options.length; d.picks[d.step] = (d.picks[d.step] + (n === "down" || n === "j" ? 1 : len - 1)) % len; d.moved = false; }
    else if (/^[1-9]$/.test(n) && +n <= step.options.length) { d.picks[d.step] = +n - 1; d.moved = false; if (step.options[+n - 1].write) d.typing = true; }
    else if (n === "enter") this.submit();
  }
  scroll(by) { const d = this.card; d.moved = true; d.scroll = Math.max(0, Math.min(this.scrollMax ?? 0, d.scroll + by)); }
  mouse(k) {
    if (k.btn === 64 || k.btn === 65) { const by = k.btn === 64 ? -3 : 3; if (this.card) this.scroll(by); else { this.pick = null; this.top = Math.max(0, this.top + by); } return; }
    const h = k.btn === 0 && k.press ? this.hits[k.row - 1] : null;
    if (!h) return;
    if (h.back) { this.card = null; return; }
    if (h.opt != null) { const d = this.card; d.picks[d.step] = h.opt; if (this.stepsOf(this.find(d.key))[d.step].options[h.opt].write) d.typing = true; return; }
    const url = h.url?.find(([a, b]) => k.col >= a && k.col <= b)?.[2];
    if (url) return this.io.url?.(url);
    if (h.key) { this.pick = h.key; this.activate(h.key); }
  }
  frame() {
    this.cursor = null;
    const rows = this.card ? this.cardFrame() : this.listFrame();
    return { rows: rows.slice(0, this.height).map((l) => pad(l, this.width)), cursor: this.cursor };
  }
}
