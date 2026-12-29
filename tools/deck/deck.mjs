// deck: Rex 창 하나에 세션 목록 | 진짜 pi | q 작업을 놓는다. 이 파일이 왼쪽(기본), 오른쪽(tasks), 빈 가운데(blank)를 모두 띄운다.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { KeyReader } from "../q/tui.mjs";
import { Sessions, Tasks } from "./panels.mjs";
import { Stage, rex } from "./stage.mjs";
import { watchPanes, hosts, readCards, cardText, recentDirs, chiefBlock, CHIEF, run } from "./sources.mjs";

const self = fileURLToPath(import.meta.url), dir = process.env.DECK_HOME ?? path.join(os.homedir(), ".local/state/deck");
const [mode = "sessions", owner] = process.argv.slice(2);
const fail = (why, code = 2) => { console.error(`deck: ${why}`); process.exit(code); };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
if (/^(-h|--help|help)$/.test(mode)) { console.log("deck: 세션 목록, pi, 큐 작업을 Rex 창 하나에 놓는다. Rex 안에서 인자 없이 부른다."); process.exit(0); }
if (!["sessions", "tasks", "blank"].includes(mode)) fail(`모르는 인자: ${mode}`);
if (!process.stdin.isTTY || !process.stdout.isTTY) fail("터미널에서 불러야 한다.");

// 화면과 키를 panel 에 잇는다.
function terminal(panel, onResize = () => {}) {
  const out = process.stdout, keys = new KeyReader();
  let prev = [], timer = null, esc = null, on = true;
  const paintNow = () => {
    timer = null;
    if (!on) return;
    const { rows, cursor } = panel.frame();
    let s = "\x1b[?2026h\x1b[?25l";
    rows.forEach((r, i) => { if (r !== prev[i]) s += `\x1b[${i + 1};1H${r}\x1b[0m`; });
    prev = rows;
    out.write(`${s}${cursor ? `\x1b[${cursor.row + 1};${cursor.col + 1}H\x1b[?25h` : ""}\x1b[?2026l`);
  };
  panel.draw = () => { timer ??= setTimeout(paintNow, 25); };
  const size = () => { panel.width = out.columns; panel.height = out.rows; prev = []; out.write("\x1b[2J"); panel.draw(); };
  out.write("\x1b[?1049h\x1b[?2004h\x1b[?1000h\x1b[?1006h\x1b]11;?\x07");
  process.stdin.setRawMode(true).setEncoding("utf8");
  process.stdin.on("data", (d) => {
    clearTimeout(esc);
    d = d.replace(/\x1b\]11;rgb:([0-9a-f]+)\/([0-9a-f]+)\/([0-9a-f]+)(?:\x07|\x1b\\)/i, (_, ...c) => { panel.light = c.slice(0, 3).reduce((n, h) => n + parseInt(h.slice(0, 2), 16), 0) > 384; panel.draw(); return ""; });
    for (const k of keys.feed(d)) panel.key(k);
    if (keys.pending) esc = setTimeout(() => keys.flush().forEach((k) => panel.key(k)), 40);
  });
  out.on("resize", () => { size(); onResize(); });
  size();
  return () => { on = false; out.write("\x1b[?1006l\x1b[?1000l\x1b[?2004l\x1b[?25h\x1b[?1049l"); try { process.stdin.setRawMode(false); } catch {} };
}
// 주인(왼쪽 칸)이 죽으면 딸린 칸도 스스로 닫힌다.
const follow = () => { if (!alive(Number(owner))) fail("왼쪽 칸 없이는 뜨지 않는다."); setInterval(() => { if (!alive(Number(owner))) process.exit(0); }, 1000); };

if (mode === "blank") {
  follow();
  terminal({ key() {}, frame() { const rows = Array(this.height).fill(" ".repeat(this.width)); rows[1] = "\x1b[2m  왼쪽에서 세션을 고르면 여기에 열린다\x1b[0m\x1b[K"; return { rows }; } });
} else if (mode === "tasks") {
  follow();
  const panel = new Tasks({ read: cardText });
  terminal(panel);
  const poll = async (host, every) => {
    const r = await readCards(host);
    if (r.cards) { panel.cards.set(host, r.cards); panel.trouble.delete(host); } else panel.trouble.set(host, r.error);
    panel.draw();
    setTimeout(poll, every, host, every);
  };
  poll("local", 5000);
  hosts().then((all) => all.slice(1).forEach((h) => poll(h, 30000)));
  setInterval(() => panel.draw(), 30000);
} else sessions();

async function sessions() {
  const left = process.env.REX_BLOCK;
  if (!left) fail("Rex 안에서 불러야 한다.");
  const stage = new Stage({ left }), lock = path.join(dir, "lock");
  try { stage.locate(); } catch (e) { fail(e.message, 1); }
  fs.mkdirSync(dir, { recursive: true });
  let held = null;
  try { held = fs.readFileSync(lock, "utf8"); } catch {}
  if (held && alive(Number(held.split(" ")[0]))) {
    const [pid, session, block] = held.split(" ");
    if (block) { spawnSync("rexboard", ["jump", `local/${block}`], { stdio: "ignore" }); try { rex("api", "call", "-s", session, "session.focus_block", JSON.stringify({ block_id: block })); } catch {} }
    fail(`이미 떠 있다 (pid ${pid}).`, 1);
  }
  // 다른 블록과 같은 창이면 새 창에서 연다. 남의 배치를 좁히지 않는다.
  const at = stage.places(), home = at.get(left);
  if ([...at.values()].filter((w) => w === home).length > 1) {
    rex("run", "-s", stage.session, "--label", "deck", "--json", "--", process.execPath, self);
    process.exit(0);
  }
  fs.writeFileSync(lock, `${process.pid} ${stage.session} ${left}`);

  let closed = false, stop = () => {}, restore = () => {};
  const quit = (code = 0) => {
    if (closed) return;
    closed = true;
    stop(); restore();
    stage.close();
    try { fs.unlinkSync(lock); } catch {}
    process.exit(code);
  };
  process.on("SIGTERM", () => quit()); process.on("SIGHUP", () => quit());
  process.on("uncaughtException", (e) => { fs.writeFileSync(path.join(dir, "crash.log"), `${new Date().toISOString()} ${e.stack}\n`); quit(1); });

  const attempt = (f) => { try { return f(); } catch (e) { panel.say(e.message, "\x1b[31m"); return null; } finally { panel.mid = stage.mid; panel.draw(); } };
  const openChief = async (focus) => {
    if (!panel.chief || !attempt(() => stage.bring(panel.chief))) {
      panel.say("치프를 여는 중", "\x1b[2m");
      const r = await chiefBlock();
      if (closed) return;
      panel.chief = r.block;
      if (!r.block) return panel.say(`치프를 열지 못했다: ${r.error ?? "봇 폴더가 없다"}`, "\x1b[31m");
      panel.flash = null;
      attempt(() => stage.bring(r.block));
    }
    attempt(() => stage.show(panel.chief, focus));
  };
  const panel = new Sessions({
    store: path.join(dir, "state.json"), quit,
    dirs: () => [...new Set([process.cwd(), os.homedir(), ...recentDirs()])],
    create: (cwd) => attempt(() => stage.show(stage.newPi(cwd))),
    open: (it) => {
      if (it.type === "chief") return openChief(true);
      const shown = it.rex === stage.session && attempt(() => stage.show(it.block));
      if (shown) run("rexboard", ["seen", it.key]);
      else if (shown === false) run("rexboard", ["jump", it.key]).then((r) => { if (!r.ok) panel.say(`그 창으로 가지 못했다: ${r.why}`, "\x1b[31m"); });
    },
  });
  panel.rex = stage.session;
  panel.hasChief = fs.existsSync(path.join(CHIEF, "bot.json"));
  const argv = (m) => [process.execPath, self, m, String(process.pid)];
  attempt(() => stage.open(process.stdout.columns, argv));
  let fitting = null;
  restore = terminal(panel, () => { clearTimeout(fitting); fitting = setTimeout(() => { if (!closed) attempt(() => stage.fit()); }, 250); });
  stop = watchPanes((rows) => { panel.panes = rows; panel.trouble = ""; panel.draw(); }, (why) => { panel.trouble = why; panel.draw(); }, left);
  setInterval(() => {
    if (closed) return;
    attempt(() => { const now = stage.sync(); if (panel.chief && !now.has(panel.chief)) panel.chief = null; });
  }, 2000);
  if (panel.hasChief) openChief(false);
}
