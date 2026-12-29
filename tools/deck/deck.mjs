// deck: 왼쪽 세션, 가운데 pi 대화, 오른쪽 q 작업을 한 화면에 놓는다. 키와 구조는 README.md 에 있다.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { KeyReader } from "../q/tui.mjs";
import { App } from "./app.mjs";
import { watchPanes, hosts, readCards } from "./sources.mjs";

const dir = process.env.DECK_HOME ?? path.join(os.homedir(), ".local/state/deck"), lock = path.join(dir, "lock");
if (process.argv.length > 2) { console.log("deck: 세션·대화·작업을 한 화면에서 본다. 인자 없이 터미널에서 부른다."); process.exit(/^(-h|--help|help)$/.test(process.argv[2]) ? 0 : 2); }
if (!process.stdin.isTTY || !process.stdout.isTTY) { console.error("deck: 터미널에서 불러야 한다."); process.exit(2); }

// 두 deck 이 같은 세션 파일에 함께 쓰지 않게 하나만 띄운다.
fs.mkdirSync(dir, { recursive: true });
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
for (let i = 0; ; i++) {
  try { fs.writeFileSync(lock, String(process.pid), { flag: "wx" }); break; } catch (e) {
    const pid = Number(fs.readFileSync(lock, "utf8"));
    if (e.code !== "EEXIST" || i || (pid && alive(pid))) { console.error(`deck: 이미 떠 있다 (pid ${pid}).`); process.exit(1); }
    fs.unlinkSync(lock);
  }
}

const out = process.stdout;
let prev = [], timer = null, closed = false;
const paintNow = () => {
  timer = null;
  if (closed) return;
  const { rows, cursor } = app.frame();
  let s = "\x1b[?2026h\x1b[?25l";
  rows.forEach((r, i) => { if (r !== prev[i]) s += `\x1b[${i + 1};1H${r}\x1b[0m`; });
  prev = rows;
  if (cursor) s += `\x1b[${cursor.row + 1};${cursor.col + 1}H\x1b[?25h`;
  out.write(`${s}\x1b[?2026l`);
};
const draw = () => { timer ??= setTimeout(paintNow, 25); };
const app = new App({ width: out.columns, height: out.rows, store: path.join(dir, "state.json"), draw, quit: () => quit(0) });

const restoreTty = () => { out.write("\x1b[?1006l\x1b[?1000l\x1b[?2004l\x1b[?25h\x1b[?1049l"); try { process.stdin.setRawMode(false); } catch {} };
let stopPanes = () => {};
async function quit(code) {
  if (closed) return;
  closed = true;
  stopPanes();
  app.save();
  restoreTty();
  await Promise.all(app.chats.map((c) => c.close()));
  try { fs.unlinkSync(lock); } catch {}
  process.exit(code);
}
for (const sig of ["SIGTERM", "SIGHUP"]) process.on(sig, () => quit(0));
process.on("uncaughtException", (e) => { fs.writeFileSync(path.join(dir, "crash.log"), `${new Date().toISOString()} ${e.stack}\n`); quit(1).then(() => {}); process.on("exit", () => console.error(`deck: 멈췄다: ${e.message}`)); });

out.write("\x1b[?1049h\x1b[2J\x1b[?2004h\x1b[?1000h\x1b[?1006h\x1b]2;deck\x07\x1b]11;?\x07");
process.stdin.setRawMode(true);
process.stdin.setEncoding("utf8");
const keys = new KeyReader();
let esc = null;
process.stdin.on("data", (d) => {
  clearTimeout(esc);
  d = d.replace(/\x1b\]11;rgb:([0-9a-f]+)\/([0-9a-f]+)\/([0-9a-f]+)(?:\x07|\x1b\\)/i, (_, ...c) => { app.light = c.slice(0, 3).reduce((n, h) => n + parseInt(h.slice(0, 2), 16), 0) > 384; draw(); return ""; });
  for (const k of keys.feed(d)) app.key(k);
  if (keys.pending) esc = setTimeout(() => keys.flush().forEach((k) => app.key(k)), 40);
});
out.on("resize", () => { app.width = out.columns; app.height = out.rows; prev = []; out.write("\x1b[2J"); draw(); });

stopPanes = watchPanes((rows) => { app.panes = rows; app.trouble.delete("rexboard"); draw(); }, (why) => { app.trouble.set("rexboard", why); draw(); });
async function poll(host, every) {
  const r = await readCards(host);
  if (closed) return;
  if (r.cards) { app.cards.set(host, r.cards); app.trouble.delete(host); } else app.trouble.set(host, r.error);
  draw();
  setTimeout(poll, every, host, every);
}
poll("local", 5000);
hosts().then((all) => all.slice(1).forEach((h) => poll(h, 30000)));
setInterval(() => app.tick(), 1000);
draw();
