// pi 오른쪽에 작업판을 연다. /side 나 Ctrl+Shift+B 로 열고 닫는다. 이 폴더 프로젝트의 큐 카드가 보인다.
// 작업판은 Rex 오른쪽 칸에서 도는 tools/side/side 다. pi 안에 그리면 대화를 덮는다.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

const here = path.dirname(fs.realpathSync(fileURLToPath(import.meta.url)));
const SIDE = path.join(here, "../../tools/side/side");
const REX = process.env.REX_BIN_DIR ? path.join(process.env.REX_BIN_DIR, "rex") : "rex";
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

// 작업판 폭은 46~60칸이다. 비율은 pi 칸에서 떼어 줄 몫이다.
export const ratioOf = (cols: number) => Math.min(50, Math.round((Math.max(46, Math.min(60, Math.round(cols * 0.36))) / cols) * 100));

export default function (pi: ExtensionAPI) {
	const block = process.env.REX_BLOCK;
	const lock = path.join(os.homedir(), ".local/state/side", `${String(block).replace(/\W/g, "_")}.json`);
	async function toggle(ctx: ExtensionContext) {
		if (ctx.mode !== "tui") return;
		if (!block) return ctx.ui.notify("작업판은 Rex 안에서만 열립니다", "warning");
		let open: { pid: number; block: string } | null = null;
		try { open = JSON.parse(fs.readFileSync(lock, "utf8")); } catch {}
		// 끄라는 신호를 보낸다. 칸을 바로 닫으면 5초 들고 있던 답을 잃는다.
		if (open && alive(open.pid)) { process.kill(open.pid, "SIGTERM"); return; }
		const cols = process.stdout.columns || 160;
		const r = await pi.exec(REX, ["split", "-b", block, "--split=right", "--ratio", String(ratioOf(cols)), "--focus=false", "--label", "작업", "--json", "--", SIDE, "--dir", ctx.cwd, "--owner", String(process.pid), "--lock", lock]);
		if (r.code !== 0) ctx.ui.notify(`작업판을 열지 못했습니다: ${(r.stderr || r.stdout).trim().split("\n")[0]}`, "error");
	}
	pi.registerCommand("side", { description: "오른쪽 작업판 열기·닫기", handler: async (_args, ctx) => toggle(ctx) });
	pi.registerShortcut("ctrl+shift+b", { description: "오른쪽 작업판 열기·닫기", handler: async (ctx) => toggle(ctx) });
}
