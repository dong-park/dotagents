#!/usr/bin/env bash
# Claude Code OTel 스팬을 로컬 SigNoz로 보낸다. 환경변수는 이 스크립트 안에서만 산다.
# 셸 프로필에 넣지 않는다 — exporter가 죽어도 Claude Code는 평소처럼 돌아야 한다.
# 근거: spec/tool-roundtrip-reduction.md
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SIGNOZ="$DIR/signoz"          # casting.yaml이 있다. 생성물 pours/는 gitignore
CH=signoz-telemetrystore-clickhouse-0-0   # ponytail: ClickHouse 직접 조회. SigNoz API는 로그인 토큰이 필요하다
export PATH="/Applications/Docker.app/Contents/Resources/bin:$HOME/.local/bin:$PATH"

need_docker() {
  command -v docker >/dev/null || { echo "docker 없음. Docker Desktop을 먼저 깔아라." >&2; exit 1; }
}

case "${1:-}" in
up)
  need_docker
  command -v foundryctl >/dev/null || curl -fsSL https://signoz.io/foundry.sh | bash
  (cd "$SIGNOZ" && foundryctl cast -f casting.yaml)
  echo "SigNoz UI http://localhost:8080 / OTLP grpc localhost:4317"
  echo "첫 기동이면 otel.sh register 를 한 번 돌려라. 계정이 없으면 컬렉터가 4317/4318을 안 연다."
  ;;
register)
  # 관리자 계정 1개. 이게 없으면 opamp 등록이 실패해 OTLP 수신 포트가 안 열린다.
  curl -s -X POST http://localhost:8080/api/v1/register -H 'Content-Type: application/json' \
    -d '{"name":"local","email":"'"${SIGNOZ_EMAIL:-admin@localhost.local}"'","password":"'"${SIGNOZ_PASSWORD:-SignozLocal!2026}"'","orgName":"local"}'
  echo
  ;;
down)
  need_docker
  docker compose -f "$SIGNOZ/pours/deployment/compose.yaml" down
  ;;
claude)
  shift
  CLAUDE_CODE_ENABLE_TELEMETRY=1 \
  CLAUDE_CODE_ENHANCED_TELEMETRY_BETA=1 \
  OTEL_TRACES_EXPORTER=otlp \
  OTEL_METRICS_EXPORTER=otlp \
  OTEL_LOGS_EXPORTER=otlp \
  OTEL_EXPORTER_OTLP_PROTOCOL=grpc \
  OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4317 \
  OTEL_SERVICE_NAME=claude-code \
  OTEL_METRIC_EXPORT_INTERVAL=5000 \
  claude "$@"
  ;;
check)
  # 최근 10분 claude-code 스팬 수. 0이면 exporter가 안 붙은 것이다.
  need_docker
  docker exec "$CH" clickhouse-client --format TabSeparatedRaw -q \
    "SELECT count() FROM signoz_traces.distributed_signoz_index_v3
     WHERE serviceName='claude-code' AND timestamp > now() - INTERVAL 10 MINUTE"
  ;;
tools)
  # 도구별 실행 시간 합. pertool.py 수치와 10% 안에서 맞아야 한다.
  need_docker
  docker exec "$CH" clickhouse-client -q \
    "SELECT name, count(), round(sum(durationNano)/1e9,1) AS sec
     FROM signoz_traces.distributed_signoz_index_v3
     WHERE serviceName='claude-code' AND timestamp > now() - INTERVAL 1 DAY
     GROUP BY name ORDER BY sec DESC LIMIT 20"
  ;;
*)
  echo "usage: otel.sh {up|register|down|claude [args]|check|tools}" >&2; exit 2 ;;
esac
