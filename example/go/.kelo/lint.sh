#!/bin/sh
# Managed by kelo (/kelo:setup) — 직접 수정하지 말 것, 재실행 시 덮어쓴다.
# 사용: sh .kelo/lint.sh [--fix] [--staged] [--json] [파일...]
#   파일을 생략하면 프로젝트 전체, 주면 그 파일이 든 패키지를 검사한다 (Go는 패키지 단위로 분석한다).
#   --staged: 마지막 커밋 이후 바뀐 파일의 위반만 보고한다 (pre-commit용)
cd "$(dirname "$0")/.." || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/go/bin:/usr/local/bin" # GUI git 클라이언트 대비

command -v go >/dev/null 2>&1 || {
  echo "kelo: go가 없어 golangci-lint를 실행할 수 없습니다 (설치: https://go.dev/doc/install)" >&2
  exit 1
}
# 레이어 규칙에는 모듈 경로가 들어 있다 — 모듈 이름이 바뀌면 경계 검사가 조용히 꺼지므로 멈춘다
module_path=$(GOWORK=off go list -m) || exit 1
[ "$module_path" = "example.com/example-go" ] || {
  echo "kelo: 모듈 이름이 바뀌었습니다 (example.com/example-go → $module_path). /kelo:setup을 다시 실행하세요" >&2
  exit 1
}
# golangci-lint는 프로젝트보다 낮은 Go로 빌드되면 실행을 거부한다 — 프로젝트의 Go 버전 이상으로 빌드한다
toolchain=$(go env GOVERSION | cut -d' ' -f1)
case "$toolchain" in go[0-9]*) export GOTOOLCHAIN="$toolchain+auto" ;; esac

fix= json= staged=
while :; do
  case "$1" in
    --fix) fix=1 ;;
    --json) json=1 ;;
    --staged) staged=1 ;;
    *) break ;;
  esac
  shift
done

# 파일 → 검사할 패키지 폴더. 중첩 모듈, 현재 OS의 빌드 태그로 제외된 패키지, Go가 무시하는 폴더는 뺀다.
packages() {
  for file in "$@"; do dirname "./${file#./}"; done | sort -u | while IFS= read -r dir; do
    case "${dir#.}/" in
      */testdata/* | */vendor/* | */_* | */.*) continue ;;
    esac
    (cd "$dir" && go list -e -f '{{if and .Module .Module.Main (or .GoFiles .CgoFiles .TestGoFiles .XTestGoFiles .InvalidGoFiles)}}{{.Module.Dir}}{{end}}' .) |
      grep -Fxq "$module" && printf '%s\n' "$dir"
  done
}

if [ $# -gt 0 ]; then
  module=$(GOWORK=off go list -m -f '{{.Dir}}') || exit 1
  targets=$(packages "$@")
else
  targets=$(go list -e ./...) || exit 1
  [ -z "$targets" ] || targets=./...
fi
[ -n "$targets" ] || {
  echo "kelo: 검사할 Go 패키지가 없습니다" >&2
  exit 0
}

# 패키지 폴더를 한 줄에 하나씩 인자로 바꾼다
IFS='
'
set -f
# shellcheck disable=SC2086
set -- $targets
set +f
unset IFS

[ -z "$fix" ] || set -- --fix "$@"
[ -z "$json" ] || set -- --output.json.path=stdout --show-stats=false "$@"
if [ -n "$staged" ] && git rev-parse -q --verify HEAD >/dev/null; then
  set -- --new-from-rev=HEAD --whole-files "$@"
fi

status=0
for config in .kelo/golangci.yml .golangci.yml .golangci.yaml .golangci.toml .golangci.json; do
  [ -f "$config" ] || continue
  go run "github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v2.16.0" \
    run -c "$config" --allow-parallel-runners "$@" || status=1
done
exit $status
