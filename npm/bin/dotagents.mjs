#!/usr/bin/env node
// npx @dong-park/dotagents [명령]: 저장소를 ~/dotagents 에 받고(있으면 최신으로) 그 안의 dotagents 를 돌린다.
// 실제 파일은 git 저장소에 있다. 이 패키지는 받아서 넘겨 주는 껍데기다.
// DOTAGENTS_DIR 로 자리를, DOTAGENTS_REPO 로 받을 곳을 바꾼다. 명령이 없으면 install 이다.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const REPO = process.env.DOTAGENTS_REPO || "https://github.com/dong-park/dotagents.git";
const DIR = process.env.DOTAGENTS_DIR || path.join(os.homedir(), "dotagents");
const say = (s) => console.log(`  \x1b[36m▸\x1b[0m ${s}`);
const die = (s) => { console.error(`  \x1b[31m✗\x1b[0m ${s}`); process.exit(1); };
const git = (...a) => spawnSync("git", a, { stdio: ["ignore", "inherit", "inherit"] });

if (spawnSync("git", ["--version"], { stdio: "ignore" }).status !== 0) die("git 이 없다. 먼저 git 을 깐다");
const [cmd = "install", ...rest] = process.argv.slice(2);

if (fs.existsSync(path.join(DIR, ".git"))) {
  // update 는 스스로 받는다. 나머지는 여기서 최신으로 맞춘다.
  if (cmd !== "update") {
    say(`있던 저장소를 최신으로: ${DIR}`);
    if (git("-C", DIR, "pull", "--ff-only", "--quiet").status) die(`git pull 실패. ${DIR} 의 바뀐 파일을 먼저 정리한다`);
  }
} else {
  if (fs.existsSync(DIR)) die(`${DIR} 이 이미 있는데 git 저장소가 아니다. DOTAGENTS_DIR 로 다른 자리를 고른다`);
  say(`받는 중: ${REPO} → ${DIR}`);
  if (git("clone", "--quiet", REPO, DIR).status) die("git clone 실패");
}

const cli = path.join(DIR, "tools", "dotagents", "dotagents.mjs");
const args = cmd === "install" && !(process.stdin.isTTY && process.stdout.isTTY) && !rest.includes("--yes") ? [cmd, "--yes", ...rest] : [cmd, ...rest];
process.exit(spawnSync(process.execPath, [cli, ...args], { stdio: "inherit" }).status ?? 1);
