// 왼쪽 세션 줄과 오른쪽 작업 카드의 재료. rexboard 와 q 를 읽기만 한다.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, execFile } from "node:child_process";
import { oneLine } from "./text.mjs";

// stdin 을 바로 닫는다. `q --on` 은 stdin 이 끝날 때까지 기다린다.
export const run = (cmd, args, timeout = 20000) => new Promise((ok) => execFile(cmd, args, { timeout, maxBuffer: 64e6 }, (err, out, stderr) => ok({ ok: !err, out: String(out), why: oneLine(stderr || err?.message || "") })).stdin?.end());

// 세션 줄 하나. 제목은 「<표시> <프로젝트>/<브랜치> · <할 일>」 꼴이다.
export function paneOf(row) {
  // 아직 말을 걸지 않은 pi 의 제목은 「π - <폴더>」다.
  const title = oneLine(row.title).replace(/^π - (.+)$/, "$1 · 새 대화").replace(/^[^\p{L}\p{N}~/.]+/u, "");
  const cut = title.indexOf(" · ");
  const project = cut > 0 ? title.slice(0, cut) : row.harness ?? "기타";
  const state = { working: "working", blocked: "ask", error: "error" }[row.state] ?? (row.state === "done" && !row.seen ? "unread" : "idle");
  return { type: "pane", key: row.key, block: row.block_id, rex: row.session_id, project: project.replace(/\/[^/]*$/, "") || project, title: cut > 0 ? title.slice(cut + 3) : title || row.tab, state, at: Date.parse(row.updated_at) || 0, host: row.host };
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
  return data.queues.flatMap((q) => q.items.map((it) => ({ type: "card", key: `${host}/${it.queue}/${it.id}`, ref: `${it.queue}/${it.id}`, queue: it.queue, host, column: columnOf(it), title: oneLine(it.title), kind: it.kind, at: it.at ?? it.mtime ?? 0, file: it.file, summary: it.summary, note: it.note?.text ?? "", pr: it.pr })));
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

// 프로젝트로 넣을 폴더 후보. 최근에 pi 를 쓴 폴더 순서다.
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

// ---------- 프로젝트와 치프 ----------
// 프로젝트는 폴더 하나다. 치프는 그 폴더에서 늘 같은 대화(chief-<이름>)를 이어 가는 pi 다.
const slug = (name) => name.normalize("NFC").replace(/[^A-Za-z0-9._-]+/g, (x) => Buffer.from(x).toString("hex"));
export const chiefId = (dir) => `chief-${slug(path.basename(dir))}`;
const repoName = (url) => url.trim().replace(/\/$/, "").replace(/\.git$/, "").split(/[/:]/).at(-1);
// 이 프로젝트의 큐 이름들: 폴더 이름, 원격 리포 이름, 서브모듈 리포 이름.
export function queuesOfDir(dir) {
  const names = [path.basename(dir)], read = (f) => { try { return fs.readFileSync(path.join(dir, f), "utf8"); } catch { return ""; } };
  for (const f of [".git/config", ".gitmodules"]) for (const m of read(f).matchAll(/^\s*url\s*=\s*(.+)$/gm)) names.push(repoName(m[1]));
  return [...new Set(names)];
}
export function chiefArgv(dir) {
  const name = path.basename(dir), queues = queuesOfDir(dir);
  const rule = `너는 「${name}」 프로젝트의 치프다. 주인은 이 프로젝트 일을 이 대화에서 너와 이야기한다. 맡은 폴더는 ${dir} 이고 맡은 큐는 ${queues.join(", ")} 이다. `
    + `첫 말을 받으면 chief 스킬을 읽고 그 스킬대로 한다. 보고판은 q brief --json --focus ${queues.join(",")} 로 만들고, 맡은 큐가 아닌 카드는 말하지 않는다.`;
  return ["pi", "--session-id", chiefId(dir), "--name", `${name} 치프`, "--append-system-prompt", rule];
}
const STATUS = path.join(os.homedir(), ".local/state/dotagents/agent-status");
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
// 떠 있는 치프의 블록. pi 확장 agent-status 가 블록마다 남긴 세션 파일 이름으로 찾는다.
export function liveChiefs(dir = STATUS) {
  const out = new Map();
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith(".json")); } catch {}
  for (const f of files) try {
    const s = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")), id = path.basename(s.session ?? "").match(/_(chief-.+)\.jsonl$/)?.[1];
    if (id && alive(s.pid)) out.set(id, f.slice(0, -5));
  } catch {}
  return out;
}
// 처음 켤 때의 프로젝트: 큐가 있고 홈에 같은 이름의 폴더가 있는 것.
export function seedProjects(root = path.join(os.homedir(), ".queue"), home = os.homedir()) {
  try { return fs.readdirSync(root).filter((n) => !n.startsWith(".")).map((n) => path.join(home, n)).filter((d) => fs.existsSync(path.join(d, ".git"))).sort(); } catch { return []; }
}
