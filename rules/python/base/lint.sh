#!/bin/sh
# Managed by kelo (/kelo:setup) — 직접 수정하지 말 것, 재실행 시 덮어쓴다.
# 사용: sh .kelo/lint.sh [--fix] [파일...]   (파일을 생략하면 프로젝트 전체)
cd "$(dirname "$0")/.." || exit 1
export PATH="$PATH:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin" # GUI git 클라이언트 대비

command -v uv >/dev/null 2>&1 || {
  echo "kelo: uv가 없어 ruff를 실행할 수 없습니다 (설치: https://docs.astral.sh/uv/)" >&2
  exit 1
}
ruff() { uv tool run -q "ruff@{{RUFF_VERSION}}" "$@"; }

fix=0
if [ "$1" = "--fix" ]; then
  fix=1
  shift
fi
[ $# -gt 0 ] || set -- .

status=0
if [ "$fix" = 1 ]; then
  ruff check --fix --force-exclude -- "$@" || status=1
  ruff format --force-exclude -- "$@" || status=1
else
  ruff check --force-exclude -- "$@" || status=1
  ruff format --check --force-exclude -- "$@" || status=1
fi
exit $status
