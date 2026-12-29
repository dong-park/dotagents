// 글을 칸 폭에 맞춘 줄로 바꾼다. 마크다운과 입력칸 줄바꿈이 여기 있다.
import { cellWidth, cols, fit, pad } from "../q/tui.mjs";
export { cellWidth, cols, fit, pad };

const RESET = "\x1b[0m";
export const S = { bold: "\x1b[1m", dim: "\x1b[2m", ital: "\x1b[3m", under: "\x1b[4m", inv: "\x1b[7m", red: "\x1b[31m", green: "\x1b[32m", yellow: "\x1b[33m", blue: "\x1b[34m", mag: "\x1b[35m", cyan: "\x1b[36m" };
export const paint = (style, s) => (style && s ? style + s + RESET : s);
// 바깥에서 온 글의 제어 문자를 뗀다. 남겨 두면 대화 속 글이 화면을 깨뜨린다.
export const clean = (s) => String(s ?? "").replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "").replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "")
  .replace(/\r\n?/g, "\n").replace(/\t/g, "  ").replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, "");
export const oneLine = (s) => clean(s).replace(/\s+/g, " ").trim();
export const bgRow = (bg, s, w) => bg + pad(s, w).replaceAll(RESET, RESET + bg) + RESET;

export function inline(text, base = "") {
  const out = [];
  let i = 0;
  const re = /`([^`\n]+)`|\*\*(.+?)\*\*|\[([^\]\n]+)\]\(<?([^)>\n]+)>?\)/g;
  for (let m; (m = re.exec(text)); ) {
    if (m.index > i) out.push([text.slice(i, m.index), base]);
    if (m[1] != null) out.push([m[1], base + S.cyan]);
    else if (m[2] != null) out.push(...inline(m[2], base + S.bold));
    else out.push([m[3], base + S.under]);
    i = re.lastIndex;
  }
  if (i < text.length) out.push([text.slice(i), base]);
  return out;
}

// 색이 붙은 조각들을 띄어쓰기에서 접는다. 한 줄보다 긴 낱말만 글자로 끊는다.
export function wrapSpans(spans, w) {
  w = Math.max(2, w);
  const lines = [];
  let line = [], used = 0, word = [], wordW = 0;
  const flushWord = () => {
    if (used && used + wordW > w) { lines.push(line); line = []; used = 0; }
    for (const c of word) {
      if (used + c[2] > w) { lines.push(line); line = []; used = 0; }
      line.push(c); used += c[2];
    }
    word = []; wordW = 0;
  };
  for (const [text, style] of spans) for (const ch of text) {
    const c = [ch, style, cellWidth(ch.codePointAt(0))];
    if (ch !== " ") { word.push(c); wordW += c[2]; continue; }
    flushWord();
    if (used + 1 <= w) { line.push(c); used++; }
  }
  flushWord();
  lines.push(line);
  return lines.map((l) => {
    while (l.length && l.at(-1)[0] === " ") l.pop();
    let out = "", cur = "";
    for (const [ch, style] of l) {
      if (style !== cur) { if (cur) out += RESET; out += style; cur = style; }
      out += ch;
    }
    return cur ? out + RESET : out;
  });
}

function table(rows, w) {
  const cells = rows.map((r) => r.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim()));
  const body = cells.filter((r) => !r.every((c) => /^:?-+:?$/.test(c)));
  const n = Math.max(...body.map((r) => r.length));
  const plain = (c) => inline(c ?? "").map(([t]) => t).join("");
  const want = Array.from({ length: n }, (_, i) => Math.max(1, ...body.map((r) => cols(plain(r[i])))));
  const room = w - 3 * (n - 1);
  if (room < n * 6) return body.flatMap((r) => wrapSpans(inline(r.join(" · ")), w));
  const size = [...want];
  while (size.reduce((a, b) => a + b, 0) > room) size[size.indexOf(Math.max(...size))]--;
  const out = [];
  body.forEach((r, k) => {
    const wrapped = size.map((s, i) => wrapSpans(inline(r[i] ?? "", k ? "" : S.bold), s));
    for (let j = 0; j < Math.max(...wrapped.map((x) => x.length)); j++) out.push(size.map((s, i) => pad(wrapped[i][j] ?? "", s)).join(paint(S.dim, " │ ")));
    if (k < body.length - 1) out.push(paint(S.dim, size.map((s) => "─".repeat(s)).join("─┼─")));
  });
  return out;
}

export function markdown(src, w) {
  const out = [], lines = clean(src).split("\n");
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const fence = l.match(/^\s*(`{3,}|~{3,})/);
    if (fence) {
      for (i++; i < lines.length && !lines[i].trim().startsWith(fence[1]); i++) for (const x of hardWrap(lines[i], w - 2)) out.push(paint(S.dim, "│ ") + x);
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(l)) {
      const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(lines[i++]);
      i--;
      out.push(...table(rows, w));
      continue;
    }
    let m;
    if (!l.trim()) { if (out.length && out.at(-1) !== "") out.push(""); }
    else if ((m = l.match(/^#{1,6}\s+(.*)/))) out.push(...wrapSpans(inline(m[1], S.bold), w));
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) out.push(paint(S.dim, "─".repeat(w)));
    else if ((m = l.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)/))) {
      const lead = " ".repeat(Math.min(8, m[1].length)) + (/\d/.test(m[2]) ? m[2] : "•") + " ";
      wrapSpans(inline(m[3]), w - lead.length).forEach((x, k) => out.push((k ? " ".repeat(lead.length) : lead) + x));
    } else if ((m = l.match(/^>\s?(.*)/))) for (const x of wrapSpans(inline(m[1], S.dim), w - 2)) out.push(paint(S.dim, "▌ ") + x);
    else out.push(...wrapSpans(inline(l), w));
  }
  while (out.at(-1) === "") out.pop();
  return out;
}

export function hardWrap(s, w) {
  w = Math.max(2, w);
  const out = [];
  let cur = "", used = 0;
  for (const ch of s) {
    const c = cellWidth(ch.codePointAt(0));
    if (used + c > w) { out.push(cur); cur = ""; used = 0; }
    cur += ch; used += c;
  }
  out.push(cur);
  return out;
}

// 여러 줄 입력칸. 글자 배열과 커서 자리만 갖는다.
export class Editor {
  constructor(text = "") { this.set(text); }
  get text() { return this.ch.join(""); }
  set(text) { this.ch = [...String(text).normalize("NFC")]; this.at = this.ch.length; }
  insert(text) { const add = [...clean(text).normalize("NFC")]; this.ch.splice(this.at, 0, ...add); this.at += add.length; }
  key(name, w = 80) {
    const c = this.ch, start = () => { let i = this.at; while (i > 0 && c[i - 1] !== "\n") i--; return i; };
    const end = () => { let i = this.at; while (i < c.length && c[i] !== "\n") i++; return i; };
    const wordLeft = () => { let i = this.at; while (i > 0 && /\s/.test(c[i - 1])) i--; while (i > 0 && !/\s/.test(c[i - 1])) i--; return i; };
    switch (name) {
      case "left": this.at = Math.max(0, this.at - 1); return true;
      case "right": this.at = Math.min(c.length, this.at + 1); return true;
      case "ctrl+left": this.at = wordLeft(); return true;
      case "ctrl+right": while (this.at < c.length && /\s/.test(c[this.at])) this.at++; while (this.at < c.length && !/\s/.test(c[this.at])) this.at++; return true;
      case "home": case "ctrl+a": this.at = start(); return true;
      case "end": case "ctrl+e": this.at = end(); return true;
      case "backspace": if (this.at) c.splice(--this.at, 1); return true;
      case "delete": c.splice(this.at, 1); return true;
      case "ctrl+u": { const s = start(); c.splice(s, this.at - s); this.at = s; return true; }
      case "ctrl+k": c.splice(this.at, end() - this.at); return true;
      case "ctrl+w": { const s = wordLeft(); c.splice(s, this.at - s); this.at = s; return true; }
      case "up": case "down": {
        const { spots, row, col } = this.layout(w), want = row + (name === "up" ? -1 : 1);
        const line = spots.map((p, i) => [p, i]).filter(([p]) => p[0] === want);
        if (!line.length) return false;
        this.at = (line.filter(([p]) => p[1] <= col).at(-1) ?? line[0])[1];
        return true;
      }
    }
    return false;
  }
  layout(w) {
    w = Math.max(2, w);
    const lines = [""], spots = [];
    let col = 0;
    for (const ch of this.ch) {
      if (ch === "\n") { spots.push([lines.length - 1, col]); lines.push(""); col = 0; continue; }
      const c = cellWidth(ch.codePointAt(0));
      if (col + c > w) { lines.push(""); col = 0; }
      spots.push([lines.length - 1, col]);
      lines[lines.length - 1] += ch; col += c;
    }
    if (col >= w) { lines.push(""); col = 0; }
    spots.push([lines.length - 1, col]);
    const [row, c] = spots[this.at];
    return { lines, spots, row, col: c };
  }
}
