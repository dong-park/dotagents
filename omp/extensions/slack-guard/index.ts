// pi 의 slack-guard 를 omp 에서도 건다. curl·ego-browser 와 MCP 전송은 pi 쪽 코드가 막는다.
// omp 의 eval 은 브라우저와 데스크톱을 직접 조작하고 HTTP 도 바로 부른다. 그 길은 여기서 막는다.
// eval 칸의 글만 보고 판단한다. 슬랙이라는 말 없이 이미 열린 슬랙 탭을 조작하면 알아채지 못한다.
import guard from "../../../pi/extensions/slack-guard/index.ts";

const SEND_URL = /slack\.com\/api\/(chat\.(postMessage|scheduleMessage|postEphemeral|meMessage)|files\.(upload|completeUpload))|hooks\.slack\.com\//;
const DIRECT_UI = /\b(browser|computer|tab|win)\s*\./;
const SEND_REASON = "슬랙 전송 차단: 글은 사용자가 직접 보낸다. 초안만 답에 적는다. 다른 길로 우회하지 않는다.";
const UI_REASON = "슬랙 화면은 eval 의 browser·computer 로 조작하지 않는다. 전송을 막아 주는 ego-browser 로 읽거나 초안을 넣는다.";

export function evalBlock(code: unknown): string | undefined {
  const text = String(code ?? "");
  if (SEND_URL.test(text)) return SEND_REASON;
  if (/slack/i.test(text) && DIRECT_UI.test(text)) return UI_REASON;
  return undefined;
}

export default function (pi: any) {
  guard(pi);
  pi.on("tool_call", ({ toolName, input }: any) => {
    const reason = toolName === "eval" ? evalBlock(input?.code) : undefined;
    return reason ? { block: true, reason } : undefined;
  });
}
