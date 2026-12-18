// dotagents 설치기 시험. 실제 홈은 건드리지 않는다: 임시 HOME 과 임시 원격 저장소를 쓴다.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { AGENTS, COMPONENTS, HOOK_MARK, ROOT, defaults, feed, frame, progressLines, rows, setHook, toggle, width } from "./dotagents.mjs";

const strip = (s) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");
const tmp = (p) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `dotagents-${p}-`)));
const env = (home, extra = {}) => ({ ...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, ".config"), XDG_CACHE_HOME: path.join(home, ".cache"), ...extra });
const g = (dir, ...a) => execFileSync("git", ["-C", dir, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

test("기본 선택: 홈에 있는 에이전트와 공용 ~/.agents, 기본으로 켠 구성 요소만", () => {
  const home = tmp("home");
  fs.mkdirSync(path.join(home, ".claude"));
  const d = defaults(home);
  assert.deepEqual(d.agents, ["claude", "agents"]);
  assert.ok(d.components.includes("skills") && d.components.includes("instructions"));
  assert.ok(!d.components.includes("lazygit") && !d.components.includes("rex"));
  assert.equal(d.updateCheck, true);
});

test("Space 로 켜고 끄면 목록 순서를 지킨다. 옵션도 같은 방식으로 바뀐다", () => {
  let ch = { agents: ["agents"], components: ["skills"], updateCheck: true };
  const items = rows(ch).filter((r) => !r.head);
  ch = toggle(ch, items.find((r) => r.id === "claude"));
  assert.deepEqual(ch.agents, ["claude", "agents"]);
  ch = toggle(ch, items.find((r) => r.id === "lazygit"));
  ch = toggle(ch, items.find((r) => r.id === "skills"));
  assert.deepEqual(ch.components, ["lazygit"]);
  ch = toggle(ch, items.find((r) => r.id === "updateCheck"));
  assert.equal(ch.updateCheck, false);
  assert.equal(items.length, AGENTS.length + COMPONENTS.length + 1);
});

test("고르는 화면: 테두리 안 줄은 폭이 같고, 고른 줄은 반전이며 켠 것은 ◉ 이다", () => {
  const ch = { agents: ["claude", "agents"], components: ["skills"], updateCheck: true };
  const lines = frame(ch, 0, "v1");
  const boxed = lines.filter((l) => strip(l).trimStart().startsWith("│"));
  assert.ok(boxed.length > 10);
  assert.equal(new Set(boxed.map((l) => width(l))).size, 1, "테두리 줄 폭이 다 같다");
  assert.ok(lines.some((l) => l.includes("\x1b[7m") && strip(l).includes("Claude Code")), "커서 줄은 반전");
  assert.ok(lines.some((l) => strip(l).includes("◉ 스킬")));
  assert.ok(lines.some((l) => strip(l).includes("○ lazygit")));
});

test("install.sh 출력을 단계로 묶는다: ▸ 줄이 단계, ✓ ! ✗ 는 그 단계의 셈", () => {
  const steps = [];
  for (const l of ["", "\x1b[1m▸ 1/5  prerequisite check\x1b[0m", "  \x1b[32m✓\x1b[0m OS: Darwin", "  ✓ git",
    "▸ 3b/5 Cursor (~/.cursor)", "  → skipped (not in --agents)", "▸ 3c/5 pi (/tmp/x/.pi/agent)", "  ! pi: npm 없음", "▸ opt  Rex 설정 + rexboard (tools/rex)", "  ✗ rex 실패", "", "✓ dotagents install complete"]) feed(steps, l);
  assert.deepEqual(steps.map((s) => s.title), ["prerequisite check", "Cursor", "pi", "Rex 설정 + rexboard"]);
  assert.deepEqual(steps.map((s) => [s.ok, s.warn, s.fail]), [[2, 0, 0], [0, 0, 0], [0, 1, 0], [0, 0, 1]]);
  const done = progressLines(steps, true).map(strip);
  assert.match(done[0], /^  ✓ prerequisite check +✓2$/);
  assert.match(done[1], /^  – Cursor +건너뜀$/, "건너뛴 단계는 – 와 건너뜀");
  assert.match(done[2], /^  ! pi +!1$/);
  assert.match(done[3], /^  ✗ /);
  assert.match(strip(progressLines(steps.slice(0, 2), false, 0)[1]), /^  ⠋ Cursor/, "진행 중인 마지막 단계는 돈다");
});

test("셸 알림 줄: 있는 rc 파일에만 한 번 넣고, 끄면 그 줄만 뺀다", () => {
  const home = tmp("rc");
  fs.writeFileSync(path.join(home, ".zshrc"), "export A=1");
  assert.deepEqual(setHook(true, home), [".zshrc"]);
  assert.deepEqual(setHook(true, home), [], "두 번 넣지 않는다");
  const text = fs.readFileSync(path.join(home, ".zshrc"), "utf8");
  assert.equal(text.split("\n").filter((l) => l.includes(HOOK_MARK)).length, 1);
  assert.ok(text.startsWith("export A=1\n"));
  assert.ok(!fs.existsSync(path.join(home, ".bashrc")), "없는 rc 파일은 만들지 않는다");
  setHook(false, home);
  assert.equal(fs.readFileSync(path.join(home, ".zshrc"), "utf8"), "export A=1\n");
});

// 임시 원격: 지금 작업 트리를 커밋 하나로 담는다. 아직 커밋하지 않은 바뀜도 시험한다.
function remote() {
  const work = tmp("src");
  execFileSync("rsync", ["-a", "--exclude", ".git", "--exclude", "node_modules", `${ROOT}/`, `${work}/`]);
  g(work, "init", "-q", "-b", "main");
  g(work, "-c", "user.name=t", "-c", "user.email=t@t", "add", "-A");
  g(work, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "base");
  const bare = path.join(tmp("bare"), "r.git");
  execFileSync("git", ["clone", "-q", "--bare", work, bare]);
  return { work, bare };
}

test("bootstrap: 터미널이 없으면 기본값으로 받아 설치하고, 명령·선택·셸 알림 줄을 남긴다", () => {
  const { bare } = remote();
  const home = tmp("boot");
  fs.writeFileSync(path.join(home, ".zshrc"), "");
  const r = spawnSync("sh", [path.join(ROOT, "bootstrap.sh"), "--agents", "claude,agents", "--components", "skills,instructions,bin"],
    { env: env(home, { DOTAGENTS_REPO: bare }), encoding: "utf8", input: "" });
  const out = strip(r.stdout + r.stderr);
  assert.equal(r.status, 0, out);
  assert.match(out, /받는 중/);
  assert.match(out, /✓ 설치 끝/);
  const dir = path.join(home, "dotagents");
  assert.equal(fs.readlinkSync(path.join(home, ".local", "bin", "dotagents")), path.join(dir, "tools", "dotagents", "dotagents"));
  assert.equal(fs.readlinkSync(path.join(home, ".claude", "skills")), path.join(dir, "skills"));
  const saved = JSON.parse(fs.readFileSync(path.join(home, ".config", "dotagents", "install.json"), "utf8"));
  assert.deepEqual(saved.agents, ["claude", "agents"]);
  assert.deepEqual(saved.components, ["skills", "instructions", "bin"]);
  assert.ok(fs.readFileSync(path.join(home, ".zshrc"), "utf8").includes(HOOK_MARK));
  assert.ok(fs.existsSync(path.join(home, ".cache", "dotagents", "install.log")));
  const again = spawnSync("sh", [path.join(ROOT, "bootstrap.sh")], { env: env(home, { DOTAGENTS_REPO: bare }), encoding: "utf8", input: "" });
  assert.equal(again.status, 0, again.stderr);
  assert.match(strip(again.stdout), /있던 저장소를 최신으로/);
});

test("update: 새 커밋을 보여 주고 받는다. 다시 돌리면 이미 최신이다. check 는 늘 0 으로 끝난다", () => {
  const { work, bare } = remote();
  const home = tmp("upd");
  const dir = path.join(home, "dotagents");
  execFileSync("git", ["clone", "-q", bare, dir]);
  const cli = path.join(dir, "tools", "dotagents", "dotagents.mjs");
  const run = (...a) => spawnSync(process.execPath, [cli, ...a], { env: env(home), encoding: "utf8" });

  let r = run("update", "--no-sync");
  assert.equal(r.status, 0, r.stderr);
  assert.match(strip(r.stdout), /이미 최신이다/);

  fs.writeFileSync(path.join(work, "NEW.md"), "x\n");
  g(work, "-c", "user.name=t", "-c", "user.email=t@t", "add", "NEW.md");
  g(work, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "새 기능 하나");
  g(work, "push", "-q", bare, "main");

  r = run("check", "--refresh");
  assert.equal(r.status, 0);
  const cached = JSON.parse(fs.readFileSync(path.join(home, ".cache", "dotagents", "check.json"), "utf8"));
  assert.equal(cached.count, 1);
  r = run("check");
  assert.equal(r.status, 0);
  assert.match(strip(r.stdout), /새 커밋 1개가 있다 · dotagents update/);

  r = run("update", "--no-sync");
  assert.equal(r.status, 0, r.stderr);
  assert.match(strip(r.stdout), /새 커밋 1개/);
  assert.match(strip(r.stdout), /새 기능 하나/);
  assert.ok(fs.existsSync(path.join(dir, "NEW.md")));
  r = run("check");
  assert.equal(strip(r.stdout), "", "받은 뒤에는 알리지 않는다");
});

test("모르는 명령은 2, help 는 0", () => {
  const cli = path.join(ROOT, "tools", "dotagents", "dotagents.mjs");
  assert.equal(spawnSync(process.execPath, [cli, "nope"], { encoding: "utf8" }).status, 2);
  const h = spawnSync(process.execPath, [cli, "help"], { encoding: "utf8" });
  assert.equal(h.status, 0);
  assert.match(h.stdout, /dotagents update/);
});
