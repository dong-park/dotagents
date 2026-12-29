// 대화 하나. 세션 파일을 읽어 차례(turn)로 묶고, 말을 걸면 `pi --mode rpc` 를 띄워 이어 간다.
import fs from "node:fs";
import { spawn } from "node:child_process";
import { StringDecoder } from "node:string_decoder";
import { oneLine } from "./text.mjs";

const textOf = (content) => (typeof content === "string" ? content : (content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("\n"));
const imagesOf = (content) => (Array.isArray(content) ? content.filter((c) => c.type === "image").length : 0);
export function toolArg(args) {
  const a = args ?? {};
  const v = a.command ?? a.path ?? a.query ?? a.url ?? a.description ?? a.title ?? a.code ?? Object.values(a).find((x) => typeof x === "string") ?? "";
  return oneLine(v).slice(0, 200);
}

export class Transcript {
  constructor() { this.turns = []; this.tools = new Map(); this.live = null; this.rev = 0; }
  get last() { return this.turns.at(-1); }
  touch() { this.rev++; if (this.last) this.last.rev = this.rev; }
  open(at, user = null, images = 0) { this.turns.push({ user, images, start: at, end: at, parts: [], rev: ++this.rev }); return this.last; }
  note(text, tone = "dim") { (this.last ?? this.open(Date.now())).parts.push({ t: "note", text: oneLine(text), tone }); this.touch(); }
  // m.timestamp 는 답을 쓰기 시작한 때다. 끝난 때는 done 으로 받는다.
  add(m, done = m.timestamp ?? Date.now()) {
    const at = m.timestamp ?? Date.now();
    if (m.role === "user") { this.open(at, textOf(m.content), imagesOf(m.content)); return; }
    if (m.role === "custom") { if (m.display !== false && textOf(m.content)) { const t = this.open(at); t.parts.push({ t: "note", text: oneLine(textOf(m.content)).slice(0, 400), tone: "dim" }); } return; }
    if (m.role === "bashExecution") { (this.last ?? this.open(at)).parts.push({ t: "tool", name: "bash", arg: oneLine(m.command), done: true }); this.touch(); return; }
    if (m.role !== "assistant" && m.role !== "toolResult") return;
    const turn = this.last ?? this.open(at);
    turn.end = Math.max(turn.end, done);
    if (m.role === "toolResult") {
      const tool = this.tools.get(m.toolCallId);
      if (tool) { tool.done = true; tool.error = Boolean(m.isError); }
    } else {
      this.live = null;
      turn.parts.push(...this.partsOf(m.content));
      if (m.stopReason === "error") turn.parts.push({ t: "note", text: `오류: ${oneLine(m.errorMessage || "까닭 없음")}`, tone: "red" });
      if (m.stopReason === "aborted") turn.parts.push({ t: "note", text: "멈춤", tone: "dim" });
    }
    this.touch();
  }
  partsOf(content) {
    const out = [];
    for (const c of content ?? []) {
      if (c.type === "text" && c.text.trim()) out.push({ t: "text", text: c.text });
      if (c.type === "toolCall") {
        const tool = this.tools.get(c.id) ?? { t: "tool", id: c.id, done: false };
        Object.assign(tool, { name: c.name, arg: toolArg(c.arguments) });
        this.tools.set(c.id, tool);
        out.push(tool);
      }
    }
    return out;
  }
  delta(e) {
    if (e.type !== "text_start" && e.type !== "text_delta" && e.type !== "text_end") return;
    this.live ??= [];
    this.live[e.contentIndex] = e.type === "text_end" ? e.content : (this.live[e.contentIndex] ?? "") + (e.delta ?? "");
    this.touch();
  }
}

// 세션 파일은 나무다. 마지막 줄에서 부모를 따라 올라간 가지가 지금 대화다.
export function branchOf(entries) {
  const by = new Map(entries.filter((e) => e.id).map((e) => [e.id, e]));
  const out = [];
  for (let e = entries.filter((x) => x.id).at(-1); e; e = by.get(e.parentId)) { out.push(e); by.delete(e.id); }
  return out.reverse();
}

// 덧붙기만 하는 세션 파일을 새로 늘어난 만큼만 읽는다.
export class SessionFile {
  constructor(file) { this.file = file; this.entries = []; this.pos = 0; this.rest = Buffer.alloc(0); this.header = null; }
  read() {
    let size;
    try { size = fs.statSync(this.file).size; } catch { return false; }
    if (size < this.pos) { this.entries = []; this.pos = 0; this.rest = Buffer.alloc(0); }
    if (size === this.pos) return false;
    const fd = fs.openSync(this.file, "r"), buf = Buffer.alloc(size - this.pos);
    let n;
    try { n = fs.readSync(fd, buf, 0, buf.length, this.pos); } finally { fs.closeSync(fd); }
    this.pos += n;
    const data = Buffer.concat([this.rest, buf.subarray(0, n)]), end = data.lastIndexOf(10);
    this.rest = data.subarray(end + 1);
    for (const line of data.subarray(0, end + 1).toString("utf8").split("\n")) {
      if (!line) continue;
      let e;
      try { e = JSON.parse(line); } catch { continue; }
      if (e.type === "session") this.header = e; else this.entries.push(e);
    }
    return true;
  }
  transcript() {
    const t = new Transcript();
    for (const e of branchOf(this.entries)) {
      if (e.type === "message") t.add(e.message, Date.parse(e.timestamp) || undefined);
      else if (e.type === "custom_message") t.add({ role: "custom", content: e.content, display: e.display, timestamp: Date.parse(e.timestamp) });
      else if (e.type === "compaction") t.note("앞 대화를 요약했다");
    }
    return t;
  }
}

export class Chat {
  constructor({ file = null, cwd, title = "", at = Date.now(), pinned = false, onChange = () => {}, command = "pi" }) {
    Object.assign(this, { file, cwd, title, at, pinned, onChange, command });
    this.proc = null; this.busy = false; this.unread = false; this.status = ""; this.model = ""; this.percent = null; this.queued = 0;
    this.asks = []; this.waiting = new Map(); this.seq = 0; this.runAt = 0;
    this.log = new Transcript();
    this.loaded = !file;
  }
  get state() { return this.asks.length ? "ask" : this.busy ? "working" : this.failed ? "error" : this.unread ? "unread" : "idle"; }
  load() {
    if (this.loaded) return;
    this.loaded = true;
    const s = new SessionFile(this.file);
    if (s.read()) this.log = s.transcript();
    else this.log.note(`세션 파일을 읽지 못했다: ${this.file}`, "red");
  }
  start() {
    if (this.proc) return;
    this.load();
    const p = spawn(this.command, ["--mode", "rpc", ...(this.file ? ["--session", this.file] : [])], { cwd: this.cwd, stdio: ["pipe", "pipe", "pipe"] });
    this.proc = p;
    let buf = "", err = "";
    const dec = new StringDecoder("utf8");
    p.stdout.on("data", (d) => {
      buf += dec.write(d);
      const lines = buf.split("\n");
      buf = lines.pop();
      for (const l of lines) { let e; try { e = JSON.parse(l); } catch { continue; } this.event(e); }
      this.onChange(this);
    });
    p.stderr.on("data", (d) => { err = (err + d).slice(-2000); });
    p.stdin.on("error", () => {});
    let gone = false;
    const end = (why) => {
      if (gone) return;
      gone = true;
      if (this.proc === p) this.proc = null;
      for (const f of this.waiting.values()) f({ success: false, error: "pi 가 끝났다" });
      this.waiting.clear();
      if (!this.closing) { this.failed = true; this.log.note(`pi 가 끝났다: ${why}${err ? ` · ${oneLine(err).slice(-300)}` : ""}`, "red"); }
      this.busy = false; this.asks = []; this.status = "";
      this.onChange(this);
    };
    p.on("error", (e) => end(e.message));
    p.on("exit", (code, sig) => end(sig ?? `코드 ${code}`));
    this.refresh();
  }
  send(cmd) {
    return new Promise((ok) => {
      if (!this.proc) return ok({ success: false, error: "pi 가 떠 있지 않다" });
      const id = `d${++this.seq}`;
      this.waiting.set(id, ok);
      this.proc.stdin.write(`${JSON.stringify({ id, ...cmd })}\n`);
    });
  }
  async refresh() {
    const s = await this.send({ type: "get_state" });
    if (s.success) {
      this.file = s.data.sessionFile ?? this.file;
      this.model = [s.data.model?.name, s.data.thinkingLevel].filter(Boolean).join(" ");
    }
    const u = await this.send({ type: "get_session_stats" });
    if (u.success) this.percent = u.data.contextUsage?.percent ?? null;
    this.onChange(this);
  }
  async prompt(message) {
    this.start();
    this.failed = false; this.at = Date.now();
    this.title ||= oneLine(message).slice(0, 80);
    const r = await this.send({ type: "prompt", message, streamingBehavior: "steer" });
    if (!r.success) { this.failed = true; this.log.note(`보내지 못했다: ${r.error ?? "까닭 없음"}`, "red"); this.onChange(this); }
    return r.success;
  }
  // 쌓인 말을 먼저 빼야 멈춘 뒤 그 말로 다시 달리지 않는다. 뺀 글은 입력칸으로 돌려준다.
  async abort() {
    const q = await this.send({ type: "clear_queue" });
    this.send({ type: "abort" });
    return q.success ? [...q.data.steering, ...q.data.followUp].join("\n") : "";
  }
  async cycleModel() { this.start(); await this.send({ type: "cycle_model" }); await this.refresh(); }
  answer(value) {
    const a = this.asks.shift();
    if (!a || !this.proc) return;
    const body = value === undefined ? { cancelled: true } : a.method === "confirm" ? { confirmed: value } : { value };
    this.proc.stdin.write(`${JSON.stringify({ type: "extension_ui_response", id: a.id, ...body })}\n`);
  }
  event(e) {
    switch (e.type) {
      case "response": { const f = this.waiting.get(e.id); this.waiting.delete(e.id); f?.(e); break; }
      case "agent_start": if (!this.busy) this.runAt = Date.now(); this.busy = true; break;
      case "agent_settled": this.busy = false; this.at = Date.now(); this.unread = true; this.status = ""; this.failed = this.log.last?.parts.at(-1)?.tone === "red"; this.refresh(); break;
      case "message_update": this.log.delta(e.assistantMessageEvent); break;
      case "message_end": this.log.add(e.message, Date.now()); break;
      case "tool_execution_end": { const t = this.log.tools.get(e.toolCallId); if (t) { t.done = true; t.error = Boolean(e.isError); this.log.touch(); } break; }
      case "queue_update": this.queued = e.steering.length + e.followUp.length; break;
      case "compaction_start": this.status = "앞 대화를 요약하는 중"; break;
      case "compaction_end": this.status = ""; break;
      case "auto_retry_start": this.status = `다시 시도 ${e.attempt}/${e.maxAttempts} · ${oneLine(e.errorMessage).slice(0, 80)}`; break;
      case "auto_retry_end": this.status = ""; break;
      case "extension_ui_request":
        if (["select", "confirm", "input", "editor"].includes(e.method)) {
          const ask = { ...e, pick: 0 };
          this.asks.push(ask);
          if (e.timeout) setTimeout(() => { this.asks = this.asks.filter((a) => a !== ask); this.onChange(this); }, e.timeout).unref();
        } else if (e.method === "notify" && e.notifyType && e.notifyType !== "info") this.log.note(e.message, e.notifyType === "error" ? "red" : "yellow");
        break;
    }
  }
  close() {
    const p = this.proc;
    if (!p) return Promise.resolve();
    this.closing = true;
    return new Promise((ok) => {
      const kill = setTimeout(() => p.kill("SIGTERM"), 1500), hard = setTimeout(() => { p.kill("SIGKILL"); ok(); }, 4000);
      p.on("exit", () => { clearTimeout(kill); clearTimeout(hard); ok(); });
      p.stdin.end();
    });
  }
}
