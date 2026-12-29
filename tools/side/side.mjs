// side: pi 오른쪽 칸의 작업판. pi 확장 work-side.ts 가 띄운다. 구조와 키는 README.md 에 있다.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { parseArgs } from "node:util";
import { KeyReader } from "../q/tui.mjs";
import { Panel } from "./panel.mjs";
import { projectOf, readCards, hosts, cardText, send, queueStamp, workerOf, openWorker, lead, run } from "./sources.mjs";

const { values: o } = parseArgs({ options: { dir: { type: "string", default: process.cwd() }, owner: { type: "string" }, lock: { type: "string" }, help: { type: "boolean", short: "h" } } });
if (o.help) { console.log("side [--dir 폴더]: 그 프로젝트의 큐 카드를 보고 답하는 작업판. pi 에서는 /side 로 연다."); process.exit(0); }
if (!process.stdin.isTTY || !process.stdout.isTTY) { console.error("side: 터미널에서 불러야 한다."); process.exit(2); }

const out = process.stdout, project = projectOf(o.dir);
let prev = [], timer = null, closed = false, esc = null;
const draw = () => { timer ??= setTimeout(() => {
  timer = null;
  if (closed) return;
  const { rows, cursor } = panel.frame();
  let s = "\x1b[?2026h\x1b[?25l";
  rows.forEach((r, i) => { if (r !== prev[i]) s += `\x1b[${i + 1};1H${r}\x1b[0m`; });
  prev = rows;
  out.write(`${s}${cursor ? `\x1b[${cursor.row + 1};${cursor.col + 1}H\x1b[?25h` : ""}\x1b[?2026l`);
}, 25); };
const quit = async () => {
  if (closed) return;
  const last = panel.flush();
  closed = true;
  out.write("\x1b[?1006l\x1b[?1000l\x1b[?2004l\x1b[?25h\x1b[?1049l");
  try { process.stdin.setRawMode(false); } catch {}
  // 들고 있던 답은 버리지 않고 보낸 뒤 끝낸다.
  await last;
  if (o.lock) fs.rmSync(o.lock, { force: true });
  process.exit(0);
};
const panel = new Panel({ width: out.columns, height: out.rows, name: project.name, draw, io: { text: cardText, lead, worker: workerOf, send: async (...a) => { const r = await send(...a); stamp = ""; return r; }, open: openWorker, url: (u) => { spawn("open", [u], { stdio: "ignore", detached: true }).unref(); }, quit } });
if (o.lock) { fs.mkdirSync(path.dirname(o.lock), { recursive: true }); fs.writeFileSync(o.lock, JSON.stringify({ pid: process.pid, block: process.env.REX_BLOCK })); }
for (const s of ["SIGTERM", "SIGHUP", "SIGINT"]) process.on(s, quit);

out.write("\x1b[?1049h\x1b[2J\x1b[?2004h\x1b[?1000h\x1b[?1006h\x1b]2;작업\x07\x1b]11;?\x07");
process.stdin.setRawMode(true).setEncoding("utf8");
const keys = new KeyReader();
process.stdin.on("data", (d) => {
  clearTimeout(esc);
  d = d.replace(/\x1b\]11;rgb:([0-9a-f]+)\/([0-9a-f]+)\/([0-9a-f]+)(?:\x07|\x1b\\)/i, (_, ...c) => { panel.light = c.slice(0, 3).reduce((n, h) => n + parseInt(h.slice(0, 2), 16), 0) > 384; draw(); return ""; });
  for (const k of keys.feed(d)) panel.key(k);
  if (keys.pending) esc = setTimeout(() => keys.flush().forEach((k) => panel.key(k)), 40);
});
out.on("resize", () => { panel.width = out.columns; panel.height = out.rows; prev = []; out.write("\x1b[2J"); draw(); });

const load = async (host) => { const r = await readCards(host, project.queues); if (r.cards) { panel.cards.set(host, r.cards); panel.trouble.delete(host); } else panel.trouble.set(host, r.error); if (!panel.pick) panel.move(0); draw(); };
let stamp = null, at = 0, busy = false;
// 이 기기의 큐 폴더가 바뀌면 바로, 아니면 15초마다 다시 읽는다. 일꾼이 켜지고 꺼지는 것은 폴더에 안 남기도 한다.
setInterval(async () => {
  if (o.owner) { try { process.kill(Number(o.owner), 0); } catch { return quit(); } }
  draw();
  const now = queueStamp();
  if (busy || (now === stamp && Date.now() - at < (panel.all.some((c) => c.column === "progress") ? 4000 : 15000))) return;
  busy = true; stamp = now; at = Date.now();
  await load("local");
  busy = false;
}, 1000);
const far = async (h) => { await load(h); setTimeout(far, 30000, h); };
hosts().then((all) => all.forEach(far));
stamp = queueStamp(); at = Date.now(); load("local");
