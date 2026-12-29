// 왼쪽 세션 줄과 오른쪽 작업 카드의 재료. rexboard 와 q 를 읽기만 한다.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, execFile } from "node:child_process";
import { oneLine } from "./text.mjs";

// stdin 을 바로 닫는다. `q --on` 은 stdin 이 끝날 때까지 기다린다.
export const run = (cmd, args, timeout = 20000) => new Promise((ok) => execFile(cmd, args, { timeout, maxBuffer: 64e6 }, (err, out, stderr) => ok({ ok: !err, out: String(out), why: oneLine(stderr || err?.message || "") })).stdin?.end());

const STATUS = path.join(os.homedir(), ".local/state/dotagents/agent-status");
export function sessionOfPane(row, dir = STATUS) {
  if (row.host !== "local") return null;
  try { return JSON.parse(fs.readFileSync(path.join(dir, `${row.block_id.replaceAll("/", "_")}.json`), "utf8")).session ?? null; } catch { return null; }
}
export function paneOf(row) {
  const title = oneLine(row.title).replace(/^[^\p{L}\p{N}~/.]+/u, "");
  const cut = title.indexOf(" · ");
  const project = cut > 0 ? title.slice(0, cut) : row.harness ?? "기타";
  const state = { working: "working", blocked: "ask", error: "error" }[row.state] ?? (row.state === "done" && !row.seen ? "unread" : "idle");
  return { type: "pane", key: row.key, project: project.replace(/\/[^/]*$/, "") || project, title: cut > 0 ? title.slice(cut + 3) : title || row.tab, state, at: Date.parse(row.updated_at) || 0, host: row.host, session: sessionOfPane(row) };
}
// 보드가 바뀔 때마다 줄 전체를 한 번에 준다. 끊기면 3초 뒤 다시 잇는다.
export function watchPanes(onRows, onError, own = process.env.REX_BLOCK) {
  let p = null, stopped = false, timer = null;
  const open = () => {
    let buf = "", err = "";
    p = spawn("rexboard", ["watch", "--json"], { stdio: ["ignore", "pipe", "pipe"] });
    p.stdout.setEncoding("utf8");
    p.stdout.on("data", (d) => {
      const lines = (buf + d).split("\n");
      buf = lines.pop();
      const last = lines.filter(Boolean).at(-1);
      if (!last) return;
      try { const rows = JSON.parse(last); if (Array.isArray(rows)) onRows(rows.filter((r) => r.block_id !== own).map(paneOf)); } catch (e) { onError(e.message); }
    });
    p.stderr.on("data", (d) => { err = String(d); });
    let gone = false;
    const end = (why) => { if (gone || stopped) return; gone = true; onError(oneLine(err) || why); timer = setTimeout(open, 3000); };
    p.on("error", (e) => end(e.message));
    p.on("exit", () => end("rexboard watch 가 끊겼다"));
  };
  open();
  return () => { stopped = true; clearTimeout(timer); p?.kill(); };
}

export const COLUMNS = [["review", "For review"], ["progress", "In progress"], ["queued", "Queued"], ["done", "Done"]];
export function columnOf(it) {
  if (it.state === "done") return "done";
  if (it.running || it.talking) return "progress";
  return it.state === "inbox" ? "review" : "queued";
}
export function cardsOf(data, host) {
  return data.queues.flatMap((q) => q.items.map((it) => ({ type: "card", key: `${host}/${it.queue}/${it.id}`, ref: `${it.queue}/${it.id}`, host, column: columnOf(it), title: oneLine(it.title), kind: it.kind, at: it.at ?? it.mtime ?? 0, file: it.file, summary: it.summary, note: it.note?.text ?? "", pr: it.pr })));
}
export async function hosts() {
  const r = await run("rex", ["hosts", "--json"]);
  try { return ["local", ...JSON.parse(r.out).hosts.map((h) => h.host.label)]; } catch { return ["local"]; }
}
export async function readCards(host) {
  const r = await run("q", [...(host === "local" ? [] : ["--on", host]), "ls", "--json"]);
  try { return { cards: cardsOf(JSON.parse(r.out), host) }; } catch { return { error: r.why || "q 출력을 읽지 못했다" }; }
}
export async function cardText(card) {
  if (card.host === "local") { try { return fs.readFileSync(card.file, "utf8"); } catch (e) { return `카드 파일을 읽지 못했다: ${e.message}`; } }
  const r = await run("q", ["--on", card.host, "chat", card.ref]);
  return `# ${card.title}\n\n${r.ok ? r.out : `카드를 읽지 못했다: ${r.why}`}`;
}

// 새 대화를 열 폴더 후보. 최근에 pi 를 쓴 폴더 순서다.
export function recentDirs(root = path.join(os.homedir(), ".pi/agent/sessions"), max = 60) {
  let dirs = [];
  try { dirs = fs.readdirSync(root).map((d) => path.join(root, d)).map((d) => [d, fs.statSync(d).mtimeMs]).sort((a, b) => b[1] - a[1]).slice(0, max); } catch {}
  const out = [];
  for (const [d] of dirs) {
    try {
      const f = fs.readdirSync(d).filter((x) => x.endsWith(".jsonl")).sort().at(-1);
      const fd = fs.openSync(path.join(d, f), "r"), b = Buffer.alloc(4096);
      const n = fs.readSync(fd, b, 0, 4096, 0);
      fs.closeSync(fd);
      const cwd = JSON.parse(b.subarray(0, n).toString("utf8").split("\n")[0]).cwd;
      if (cwd && !out.includes(cwd) && fs.existsSync(cwd)) out.push(cwd);
    } catch {}
  }
  return out;
}
