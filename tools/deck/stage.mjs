// Rex 창 하나를 세션 | 진짜 pi | 작업 으로 짠다. 가운데 pi 는 원래 있던 창에서 자리를 바꿔 데려온다.
// 빈 블록(blank) 하나가 데려온 pi 의 원래 자리를 지킨다. 그래서 돌려보낼 때 제자리로 간다.
import path from "node:path";
import { spawnSync } from "node:child_process";
import { oneLine } from "./text.mjs";

const REX = process.env.REX_BIN_DIR ? path.join(process.env.REX_BIN_DIR, "rex") : "rex";
export function rex(...args) {
  const r = spawnSync(REX, args, { encoding: "utf8", timeout: 10000, stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64e6 });
  if (r.error || r.status) throw new Error(oneLine(r.stderr || r.error?.message || `rex ${args[0]} 실패`));
  try { return JSON.parse(r.stdout); } catch { return {}; }
}
const call = (session, method, params = {}) => rex("api", "call", "-s", session, method, JSON.stringify(params));
export const placesOf = (view) => new Map((view.windows ?? []).flatMap((w) => (w.layers ?? []).flatMap((l) => (l.blocks ?? []).map((b) => [b.block_id, w.window_id]))));

export class Stage {
  constructor({ left, api = call, run = rex }) { Object.assign(this, { left, api, run }); this.mid = this.right = this.blank = this.session = null; }
  locate() {
    for (const s of this.run("ls", "--json").sessions) if (placesOf(this.api(s.session_id, "session.view")).has(this.left)) { this.session = s.session_id; return; }
    throw new Error("이 블록이 든 Rex 세션을 찾지 못했다");
  }
  places() { return placesOf(this.api(this.session, "session.view")); }
  split(anchor, ratio, label, argv) {
    return this.run("split", "-s", this.session, "-b", anchor, "--split=right", "--ratio", String(ratio), "--focus=false", "--label", label, "--json", "--", ...argv).block_ids[0];
  }
  // 창 폭에 맞는 칸 수. 좁으면 작업 칸이 없다.
  plan(cols) { return { left: cols >= 150 ? 32 : 26, right: cols >= 130 ? Math.min(46, Math.round(cols * 0.26)) : 0 }; }
  open(cols, argv) {
    this.argv = argv; this.cols = cols; this.dismissed = false;
    this.mid = this.blank = this.split(this.left, Math.round((1 - this.plan(cols).left / cols) * 100), "deck", argv("blank"));
    this.addRight();
  }
  addRight() {
    const { left, right } = this.plan(this.cols);
    if (right) this.right = this.split(this.mid, Math.round((right / (this.cols - left)) * 100), "deck 작업", this.argv("tasks"));
  }
  // Rex 는 새 창을 80칸으로 띄운 뒤 화면에 맞춰 넓힌다. 폭이 바뀌면 칸을 다시 나눈다.
  // 폭이 그대로면 손대지 않는다. 사용자가 끌어 옮긴 경계를 지킨다.
  fit() {
    this.sync();
    const width = (b) => (b ? this.run("block", "call", "-s", this.session, "-b", b, "size").columns : 0);
    const cols = width(this.left) + width(this.mid) + width(this.right);
    if (Math.abs(cols - this.cols) < 4) return;
    this.cols = cols;
    const { left, right } = this.plan(cols), border = (x, y, ratio) => this.api(this.session, "session.resize_pane", { direction: "horizontal", before_block_id: x, after_block_id: y, ratio });
    if (this.right && !right) { this.run("block", "close", "-s", this.session, this.right); this.right = null; }
    border(this.left, this.mid, left / cols);
    if (this.right) border(this.mid, this.right, 1 - right / (cols - left));
    else if (!this.dismissed) this.addRight();
  }
  // 가운데 pi 가 끝나거나 옮겨져 자리가 비면 빈 블록을 다시 놓는다.
  sync(at = this.places()) {
    const home = at.get(this.left);
    if (this.right && at.get(this.right) !== home) { this.right = null; this.dismissed = true; }
    if (this.mid && at.get(this.mid) === home) return at;
    const { left, right } = this.plan(this.cols);
    if (!at.has(this.blank)) this.blank = this.split(this.left, 50, "deck", this.argv("blank"));
    // 작업 칸 앞에 놓아야 「세션 | (가운데 | 작업)」 짜임이 그대로다.
    this.api(this.session, "session.move_block", { block_id: this.blank, direction: "horizontal", ...(this.right
      ? { anchor_block_id: this.right, side: "before", ratio: 1 - right / (this.cols - left) } : { anchor_block_id: this.left, side: "after", ratio: left / this.cols }) });
    this.mid = this.blank;
    return this.places();
  }
  swap(a, b) { this.api(this.session, "session.swap_blocks", { block_id: a, other_block_id: b }); }
  // 이 Rex 세션에 없는 블록이면 false 다.
  show(block, focus = true) {
    const at = this.sync();
    if (!at.has(block)) return false;
    if (block === this.left || block === this.right) return false;
    if (block !== this.mid) {
      // 새 pi 를 먼저 데려온 뒤 앞 pi 를 돌려보낸다. 빈 화면이 끼지 않는다.
      const old = this.mid;
      this.swap(block, old);
      this.mid = block;
      if (old !== this.blank && block !== this.blank) this.swap(old, this.blank);
    }
    if (focus) this.api(this.session, "session.focus_block", { block_id: block });
    return true;
  }
  // 다른 Rex 세션에 있는 블록의 창을 이 세션으로 옮긴다.
  bring(block) {
    if (this.places().has(block)) return true;
    for (const s of this.run("ls", "--json").sessions) {
      const w = placesOf(this.api(s.session_id, "session.view")).get(block);
      if (w) { this.api(s.session_id, "session.transfer_window", { window_id: w, to_session_id: this.session, focus: false }); return true; }
    }
    return false;
  }
  newPi(cwd) { return this.run("run", "-s", this.session, "--focus=false", "--interactive", "-c", cwd, "--json", "--", "pi").block_ids[0]; }
  close() {
    try { const at = this.places(); if (this.mid !== this.blank && at.has(this.mid) && at.has(this.blank)) this.swap(this.mid, this.blank); } catch {}
    for (const b of [this.blank, this.right]) if (b) try { spawnSync(REX, ["block", "close", "-s", this.session, b], { timeout: 5000, stdio: "ignore" }); } catch {}
  }
}
