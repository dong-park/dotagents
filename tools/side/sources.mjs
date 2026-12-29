// 작업판의 재료. 이 프로젝트의 큐 카드, 카드 본문, 일꾼이 지금 하는 일을 읽는다.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile, execFileSync } from "node:child_process";
import { oneLine } from "./text.mjs";

export const QUEUE = process.env.Q_HOME ?? path.join(os.homedir(), ".queue");
const SESSIONS = path.join(os.homedir(), ".pi/agent/sessions");

// stdin 을 바로 닫는다. `q --on` 은 stdin 이 끝날 때까지 기다린다. 여기서 보내는 답은 주인의 답이다.
export const run = (cmd, args, timeout = 30000) => new Promise((ok) => execFile(cmd, args, { timeout, maxBuffer: 64e6, env: { ...process.env, Q_FROM: "owner" } }, (err, out, stderr) => ok({ ok: !err, out: String(out), why: oneLine(stderr || err?.message || "") })).stdin?.end());
const on = (host) => (host === "local" ? [] : ["--on", host]);

// 이 폴더의 큐 이름: 리포 폴더, 원격 리포, 서브모듈 리포. 리포 밖이면 null 이고 모든 큐를 보인다.
export function projectOf(dir) {
  const git = (...a) => { try { return execFileSync("git", ["-C", dir, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return ""; } };
  const top = git("rev-parse", "--show-toplevel");
  if (!top) return { name: "모든 프로젝트", queues: null };
  const urls = [git("config", "--get-regexp", "^remote\\..*\\.url$"), git("config", "-f", path.join(top, ".gitmodules"), "--get-regexp", "url$")].join("\n").split("\n").filter(Boolean);
  const repos = urls.map((l) => l.split(" ").pop().replace(/\/+$/, "").replace(/\.git$/, "").split(/[/:]/).pop());
  // 워크트리는 폴더 이름이 브랜치라 원격 리포 이름을 쓴다.
  return { name: repos[0] && fs.statSync(path.join(top, ".git")).isFile() ? repos[0] : path.basename(top), queues: [...new Set([path.basename(top), ...repos])] };
}

export const COLUMNS = [["review", "확인할 것"], ["progress", "하는 중"], ["queued", "할 일"], ["done", "끝남"]];
export const columnOf = (it) => (it.state === "done" ? "done" : it.running || it.talking ? "progress" : it.state === "inbox" ? "review" : "queued");
export function cardsOf(data, host, queues = null) {
  return data.queues.filter((q) => !queues || queues.includes(q.name)).flatMap((q) => q.items.map((it) => ({
    key: `${host}/${q.name}/${it.id}`, ref: `${q.name}/${it.id}`, queue: q.name, id: it.id, host, column: columnOf(it), title: oneLine(it.title), kind: it.kind, at: it.at ?? it.mtime ?? 0,
    since: q.workers?.find((w) => w.id === it.id)?.since ?? null, file: it.file, summary: it.summary ?? "", questions: it.questions ?? [], note: it.note?.text ?? "", picks: it.note?.picks ?? {}, prereq: it.prereq ?? [],
    pr: /^https:\/\//.test(it.pr ?? "") ? it.pr : null, session: it.session ?? `q-${q.name}-${it.id}`,
  })));
}
export async function readCards(host, queues) {
  const r = await run("q", [...on(host), "ls", "--json"]);
  try { return { cards: cardsOf(JSON.parse(r.out), host, queues) }; } catch { return { error: r.why || "q 출력을 읽지 못했다" }; }
}
export async function hosts() {
  const r = await run("rex", ["hosts", "--json"]);
  try { return JSON.parse(r.out).hosts.map((h) => h.host.label); } catch { return []; }
}
export async function cardText(card) {
  if (card.host === "local") { try { return fs.readFileSync(card.file, "utf8"); } catch (e) { return `카드 파일을 읽지 못했다: ${e.message}`; } }
  const r = await run("q", [...on(card.host), "chat", card.ref]);
  return r.ok ? r.out : `카드를 읽지 못했다: ${r.why}`;
}
export const send = (card, act, text) => run("q", [...on(card.host), act, card.ref, ...(text ? [text] : [])], 120000);

// 큐 폴더가 바뀌었는지만 싸게 본다. 바뀌었을 때만 q 를 부른다.
export function queueStamp(root = QUEUE) {
  const at = (p) => { try { return fs.statSync(p).mtimeMs; } catch { return 0; } };
  try { return fs.readdirSync(root).filter((n) => !n.startsWith(".")).flatMap((n) => ["todo", "inbox", "done", ".run"].map((s) => at(path.join(root, n, s)))).join(); } catch { return ""; }
}

// 카드 본문에서 화면에 먼저 보일 부분. 결과 카드는 가장 새 결과, 나머지는 무엇을 하는 일인지다.
export function lead(text, kind) {
  const parts = text.split(/^## /m).slice(1).map((s) => { const i = s.indexOf("\n"); return [s.slice(0, i < 0 ? s.length : i).trim(), i < 0 ? "" : s.slice(i + 1).trim()]; });
  const want = kind === "result" ? /^결과/ : /^(목적|제안|문제)/;
  return parts.find(([h, b]) => want.test(h) && b)?.[1] ?? parts.find(([h, b]) => !/^(질문|답|자동|완료 조건|결과|범위 밖|마감)/.test(h) && b)?.[1] ?? "";
}

// ---------- 일꾼 ----------
const files = new Map();
export function sessionFile(id, root = SESSIONS) {
  const hit = files.get(id);
  if (hit && fs.existsSync(hit)) return hit;
  try { for (const d of fs.readdirSync(root)) { let f; try { f = fs.readdirSync(path.join(root, d)).filter((x) => x.endsWith(`_${id}.jsonl`)).sort().at(-1); } catch { continue; } if (f) { files.set(id, path.join(root, d, f)); return files.get(id); } } } catch {}
  return null;
}
const short = (p) => String(p ?? "").replace(os.homedir(), "~").split("/").slice(-3).join("/");
export function stepOf(name, a = {}) {
  if (name === "read") return `읽음 ${short(a.path)}`;
  if (name === "edit" || name === "write") return `고침 ${short(a.path)}`;
  if (name === "bash" || name === "bg_run") {
    const line = String(a.command ?? "").split("\n").map((l) => l.trim()).find((l) => l && !l.startsWith("#")) ?? "";
    return `$ ${oneLine(line.replace(/^cd\s+("[^"]*"|\S+)\s*(&&|;)\s*/, ""))}`;
  }
  return oneLine(`${name} ${a.title ?? a.query ?? a.url ?? a.description ?? ""}`);
}
const lines = (s) => (s ? String(s).replace(/\n$/, "").split("\n").length : 0);
// 마지막으로 시킨 말 뒤에 한 일만 본다.
export function digest(entries) {
  const from = entries.findLastIndex((e) => e.type === "message" && e.message.role === "user");
  const steps = [], byId = new Map(), changed = new Map();
  let said = "";
  for (const e of entries.slice(from + 1)) {
    const m = e.type === "message" ? e.message : null;
    if (m?.role === "toolResult") { const s = byId.get(m.toolCallId); if (s) { s.done = true; s.error = Boolean(m.isError); } }
    if (m?.role !== "assistant") continue;
    for (const c of m.content) {
      if (c.type === "text" && c.text.trim()) said = oneLine(c.text);
      if (c.type !== "toolCall") continue;
      const a = c.arguments ?? {}, s = { at: Date.parse(e.timestamp), text: stepOf(c.name, a), done: false, error: false, name: c.name };
      steps.push(s); byId.set(c.id, s);
      if ((c.name === "edit" || c.name === "write") && a.path) {
        const f = changed.get(a.path) ?? { add: 0, del: 0 };
        for (const x of c.name === "write" ? [{ newText: a.content }] : a.edits ?? [a]) { f.add += lines(x.newText); f.del += lines(x.oldText); }
        changed.set(a.path, f);
      }
    }
  }
  // 잇달아 읽은 파일은 한 줄로 묶는다.
  const packed = [];
  for (const s of steps) { const p = packed.at(-1); if (s.name === "read" && p?.name === "read" && p.done && s.done) { p.n = (p.n ?? 1) + 1; p.text = `읽음 파일 ${p.n}개`; } else packed.push({ ...s }); }
  const open = steps.findLast((s) => !s.done);
  return { steps: packed, changed: [...changed].map(([p, n]) => ({ path: short(p), ...n })), now: open?.text ?? (said || "생각하는 중") };
}
const seen = new Map();
export function workerOf(id, root) {
  const f = sessionFile(id, root);
  if (!f) return null;
  const size = fs.statSync(f).size, hit = seen.get(f);
  if (hit?.size === size) return hit.data;
  const entries = fs.readFileSync(f, "utf8").split("\n").flatMap((l) => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } });
  const data = { ...digest(entries), cwd: entries.find((e) => e.type === "session")?.cwd };
  seen.set(f, { size, data });
  return data;
}
// 일하는 일꾼은 그 창으로 가고, 쉬는 일꾼은 새 창에서 같은 대화를 연다. 같은 세션을 둘이 쓰지 않는다.
export async function openWorker(card) {
  if (card.host !== "local") return "다른 기기의 일꾼은 여기서 열지 못한다";
  if (card.column === "progress") {
    const r = await run("term", ["ls", "--label", `q.item=${card.id}`, "--json"]);
    let t; try { t = JSON.parse(r.out).terminals.find((x) => x.state === "live" && x.labels["q.queue"] === card.queue); } catch {}
    if (!t) return "일꾼 창을 찾지 못했다";
    const j = await run("rexboard", ["jump", `local/block:${t.address}`]);
    return j.ok ? "" : `일꾼 창으로 가지 못했다: ${j.why}`;
  }
  const w = workerOf(card.session);
  if (!w?.cwd) return "아직 일꾼이 시작하지 않은 카드다";
  const r = await run("rex", ["run", "--interactive", "--label", card.ref, "-c", w.cwd, "--", "pi", "--session-id", card.session]);
  return r.ok ? "" : `일꾼 대화를 열지 못했다: ${r.why}`;
}
