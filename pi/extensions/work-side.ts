// 카드 한 장이 pi 하나인 작업판. 치프 pi 가 card 도구로 일을 나눠 맡기고, 오른쪽 칸에서 그 pi 들을 보고 연다.
//   치프 pi:     /side, Ctrl+Shift+B 로 작업판을 여닫는다. 카드가 열려 있으면 목록으로 돌린다. card 도구를 쓴다.
//   카드의 pi:   Ctrl+Shift+B 로 목록으로 돌아간다. SIDE_CARD 가 있으면 카드의 pi 다. 카드를 또 만들지 않는다.
// 화면은 tools/side/side 가 Rex 오른쪽 칸에서 그린다. pi 안에 그리면 대화를 덮는다.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { isKeyRelease, matchesKey } from "@earendil-works/pi-tui";

const here = path.dirname(fs.realpathSync(fileURLToPath(import.meta.url)));
const SIDE = path.join(here, "../../tools/side");
const KEY = "ctrl+shift+b";

// 작업판 폭은 46~60칸이다. 비율은 pi 칸에서 떼어 줄 몫이다.
export const ratioOf = (cols: number) => Math.min(50, Math.round((Math.max(46, Math.min(60, Math.round(cols * 0.36))) / cols) * 100));

export default async function (pi: ExtensionAPI) {
	const cards: any = await import(pathToFileURL(path.join(SIDE, "cards.mjs")).href);
	const block = process.env.REX_BLOCK;
	const locks = () => { try { return fs.readdirSync(cards.DIR).filter((f) => f.endsWith(".json")).flatMap((f) => { try { return [JSON.parse(fs.readFileSync(path.join(cards.DIR, f), "utf8"))]; } catch { return []; } }).filter((l) => cards.alive(l.pid)); } catch { return []; } };

	if (process.env.SIDE_CARD) {
		// 단축키로 등록하면 질문 창이 떠 있는 동안 듣지 않는다. 터미널 입력에서 먼저 받는다.
		pi.on("session_start", (_e, ctx) => {
			if (ctx.mode !== "tui") return;
			ctx.ui.setWidget("work-side", [ctx.ui.theme.fg("dim", " ‹ 작업 목록 Ctrl+Shift+B")]);
			ctx.ui.onTerminalInput((data) => {
				if (isKeyRelease(data) || !matchesKey(data, KEY)) return;
				const at = locks().find((l) => l.showing === block);
				if (at) process.kill(at.pid, "SIGUSR2");
				else ctx.ui.notify("이 대화를 연 작업판이 없습니다", "warning");
				return { consume: true };
			});
		});
		return;
	}

	const lock = path.join(cards.DIR, `${String(block).replace(/\W/g, "_")}.json`);
	const running = () => { try { const l = JSON.parse(fs.readFileSync(lock, "utf8")); return cards.alive(l.pid) ? l : null; } catch { return null; } };
	const open = async (ctx: ExtensionContext) => {
		const r = await pi.exec(process.env.REX_BIN_DIR ? path.join(process.env.REX_BIN_DIR, "rex") : "rex", ["split", "-b", block!, "--split=right", "--ratio", String(ratioOf(process.stdout.columns || 160)), "--focus=false", "--label", "작업", "--json", "--",
			path.join(SIDE, "side"), "--dir", ctx.cwd, "--owner", String(process.pid), "--block", block!, "--lock", lock]);
		if (r.code !== 0) ctx.ui.notify(`작업판을 열지 못했습니다: ${(r.stderr || r.stdout).trim().split("\n")[0]}`, "error");
	};
	const toggle = async (ctx: ExtensionContext) => {
		if (ctx.mode !== "tui") return;
		if (!block) return ctx.ui.notify("작업판은 Rex 안에서만 열립니다", "warning");
		const l = running();
		if (l) process.kill(l.pid, l.showing ? "SIGUSR2" : "SIGTERM"); // 카드가 열려 있으면 목록으로, 목록이면 닫기
		else await open(ctx);
	};
	pi.registerCommand("side", { description: "오른쪽 작업판 열기·닫기", handler: async (_args, ctx) => toggle(ctx) });
	pi.registerShortcut(KEY, { description: "오른쪽 작업판 열기·닫기", handler: async (ctx) => toggle(ctx) });
	if (!block) return;

	pi.registerTool({
		name: "card",
		label: "작업 카드",
		description: "일을 뒤에서 도는 pi 에게 나눠 맡기고 관리한다. 카드 한 장이 pi 하나다. start 는 cards 로 한 번에 여러 개를 띄우고 바로 돌아온다. list 는 이 프로젝트 카드의 상태와 마지막 답 첫 줄, read 는 그 카드의 마지막 답 전문, say 는 그 pi 에게 말하기, done 은 pi 를 닫고 끝남으로 옮기기다.",
		promptSnippet: "일을 뒤에서 도는 pi 에게 나눠 맡기고 오른쪽 작업판의 카드로 관리한다",
		promptGuidelines: [
			"주인이 일을 맡기거나 나눠서 하라고 하면 card 의 start 로 띄운다. 서로 기대지 않는 일만 함께 띄운다. 직접 하는 편이 빠른 작은 일은 띄우지 않는다.",
			"card start 의 prompt 는 앞 대화를 모르는 사람이 읽는다. 목적, 지금 동작, 바뀐 뒤 동작, 완료 조건, 관련 파일을 그 안에 다 쓴다.",
			"card 로 맡긴 일은 끝나기를 기다리거나 되풀이해 확인하지 않는다. 주인이 오른쪽 작업판에서 직접 본다. 주인이 물으면 card 의 list 나 read 로 확인해 답한다.",
			"card 의 done 은 주인이 그 일을 끝내라고 할 때만 쓴다.",
		],
		parameters: {
			type: "object",
			required: ["action"],
			properties: {
				action: { type: "string", enum: ["start", "list", "read", "say", "done"] },
				cards: { type: "array", minItems: 1, maxItems: 10, description: "start 할 일들", items: { type: "object", required: ["title", "prompt"], properties: { title: { type: "string", description: "끝나면 달라지는 것. 25자 안" }, prompt: { type: "string", description: "맡길 일 전문" }, cwd: { type: "string", description: "일할 폴더. 없으면 지금 폴더" } } } },
				id: { type: "string", description: "read, say, done 할 카드" },
				text: { type: "string", description: "say 할 말" },
			},
		} as any,
		executionMode: "sequential",
		async execute(_id: string, p: any, _signal: any, _update: any, ctx: ExtensionContext) {
			const done = (text: string) => ({ content: [{ type: "text" as const, text }], details: {} });
			const project = cards.projectOf(ctx.cwd);
			const row = (c: any) => { const v = cards.viewOf(c); return `${v.id} · ${v.state} · ${v.title}${v.state === "ask" ? ` · 묻는 말: ${v.message}` : v.said ? ` · ${cards.oneLine(v.said.split("\n")[0])}` : ""}${v.pr ? ` · ${v.pr}` : ""}`; };
			if (p.action === "list") return done(cards.list(project.key).filter((c: any) => !c.done).map(row).join("\n") || "열린 카드가 없다");
			if (p.action === "start") {
				if (!p.cards?.length) throw new Error("cards 가 있어야 한다");
				const rex = cards.rexSessionOf(block);
				// 폴더가 하나라도 없으면 아무것도 띄우지 않는다.
				const jobs = p.cards.map((c: any) => { const cwd = path.resolve(ctx.cwd, (c.cwd ?? ".").replace(/^~(?=\/|$)/, process.env.HOME ?? "~")); if (!fs.existsSync(cwd)) throw new Error(`폴더가 없다: ${cwd}`); return { ...c, cwd }; });
				const made = jobs.map((j: any) => { const c = cards.start(j, rex); return c.project === project.key ? c : cards.save({ ...c, project: project.key }); });
				if (ctx.mode === "tui" && !running()) await open(ctx);
				return done(`띄웠다. 오른쪽 작업판에 보인다.\n${made.map((c: any) => `${c.id} · ${c.title}`).join("\n")}`);
			}
			const c = p.id && cards.load(p.id);
			if (!c || c.project !== project.key) throw new Error(`이 프로젝트에 없는 카드다: ${p.id ?? "(id 없음)"}`);
			if (p.action === "read") return done(`${row(c)}\n\n${cards.talkOf(c).said || "아직 답이 없다"}`);
			if (p.action === "say") { if (!p.text?.trim()) throw new Error("text 가 있어야 한다"); await cards.say(c, p.text.trim(), cards.rexSessionOf(block)); return done("전했다"); }
			cards.finish({ ...c, pr: cards.talkOf(c).pr });
			return done("끝냈다");
		},
	});
}
