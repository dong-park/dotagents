// deck: Rex 창 하나에 세션 목록 | 진짜 pi | q 작업을 놓는다. 이 파일이 왼쪽(기본), 오른쪽(tasks), 빈 가운데(blank)를 모두 띄운다.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { KeyReader } from "../q/tui.mjs";
import { Sessions, Tasks } from "./panels.mjs";
import { Stage, rex } from "./stage.mjs";
import { watchPanes, hosts, readCards, cardText, recentDirs, seedProjects, liveChiefs, chiefId, chiefArgv, queuesOfDir, run } from "./sources.mjs";

const [mode = "sessions", owner, home] = process.argv.slice(2);
// 딸린 칸은 Rex 서버의 환경에서 뜬다. 그래서 상태 폴더를 인자로 받는다.
const self = fileURLToPath(import.meta.url), dir = home ?? process.env.DECK_HOME ?? path.join(os.homedir(), ".local/state/deck");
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
  // 왼쪽 칸이 지금 연 프로젝트를 파일로 알린다.
  let seen = null;
  const look = () => { let t = null; try { t = fs.readFileSync(path.join(dir, "focus"), "utf8"); } catch {} if (t !== seen) { seen = t; const d = t?.trim(); panel.focus(d ? { dir: d, name: path.basename(d), queues: queuesOfDir(d) } : null); } };
  look();
  setInterval(look, 300);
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
  const at = stage.places();
  if ([...at.values()].filter((w) => w === at.get(left)).length > 1) {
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
  const focusFile = path.join(dir, "focus");
  const point = (d) => { fs.writeFileSync(focusFile, d ?? ""); if (panel.projects.includes(d) && d !== panel.last) { panel.last = d; panel.save(); } };
  const reveal = (it, focus = true) => {
    const shown = it.rex === stage.session && attempt(() => stage.show(it.block, focus)), key = it.pane ?? it.key;
    if (shown === null) return;
    if (shown) { point(it.dir); if (it.type === "pane" || it.pane) run("rexboard", ["seen", key]); }
    else run("rexboard", ["jump", key]).then((r) => { if (!r.ok) panel.say(`그 창으로 가지 못했다: ${r.why}`, "\x1b[31m"); });
  };
  // 켜진 치프를 찾는다. 막 띄운 치프는 상태 파일이 생기기 전이라 started 로 기억한다.
  const started = new Map();
  const findChiefs = (now = stage.places()) => {
    const live = liveChiefs();
    for (const [d, b] of started) if (!now.has(b)) started.delete(d);
    panel.chiefs = new Map(panel.projects.flatMap((d) => { const b = started.get(d) ?? live.get(chiefId(d)); return b ? [[d, b]] : []; }));
  };
  const openChief = (d, focus = true) => {
    if (!fs.existsSync(d)) return panel.say(`폴더가 없다: ${d}`, "\x1b[31m");
    attempt(() => findChiefs());
    if (!panel.chiefs.has(d)) attempt(() => { const b = stage.launch(d, chiefArgv(d), `${path.basename(d)} 치프`); started.set(d, b); panel.chiefs.set(d, b); });
    const it = panel.rows().find((r) => r.key === `chief:${d}`);
    if (it?.block) reveal(it, focus);
  };
  const panel = new Sessions({
    store: path.join(dir, "state.json"), quit,
    dirs: () => [...new Set([process.cwd(), os.homedir(), ...recentDirs()])],
    seed: seedProjects,
    create: (d) => { if (attempt(() => stage.show(stage.launch(d)))) point(d); },
    open: (it) => (it.type === "chief" ? openChief(it.dir) : reveal(it)),
  });
  panel.rex = stage.session;
  const argv = (m) => [process.execPath, self, m, String(process.pid), dir];
  attempt(() => stage.open(process.stdout.columns, argv));
  let fitting = null;
  restore = terminal(panel, () => { clearTimeout(fitting); fitting = setTimeout(() => { if (!closed) attempt(() => stage.fit()); }, 250); });
  stop = watchPanes((rows) => { panel.panes = rows; panel.trouble = ""; panel.draw(); }, (why) => { panel.trouble = why; panel.draw(); }, left);
  setInterval(() => {
    if (closed) return;
    attempt(() => { findChiefs(stage.sync()); });
  }, 2000);
  point(null);
  if (panel.projects.includes(panel.last)) openChief(panel.last, false);
  panel.pick = `chief:${panel.last ?? panel.projects[0]}`;
}
