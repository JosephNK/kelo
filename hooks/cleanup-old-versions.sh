#!/usr/bin/env bash
# Cleanup old kelo plugin cache versions on Claude Code session start.
#
# 여러 세션이 서로 다른 버전을 동시에 쓸 수 있으므로, 아래를 모두 만족하는 버전만 지운다:
#   - 이 hook이 실행 중인 버전보다 낮다 (구버전 세션이 새로 설치된 버전을 지우지 않게)
#   - Claude Code가 미사용으로 표시(.orphaned_at, epoch ms)한 지 7일이 지났다
#     (업데이트 전에 시작해 아직 이전 버전을 쓰는 세션이 깨지지 않게)
# 판단할 수 없으면 남긴다.
set -euo pipefail

KEEP_DAYS=7

PLUGIN_ROOT="${CLAUDE_PLUGIN_ROOT:-}"
if [ -z "$PLUGIN_ROOT" ] || [ ! -d "$PLUGIN_ROOT" ]; then
  exit 0
fi

CACHE_DIR="$(cd "$PLUGIN_ROOT/.." && pwd)"
CURRENT_VERSION="$(basename "$PLUGIN_ROOT")"

# Safety: only operate inside the kelo/kelo cache namespace.
case "$CACHE_DIR" in
  */.claude/plugins/cache/kelo/kelo) ;;
  *) exit 0 ;;
esac

VERSION_RE='^([0-9]{1,9})\.([0-9]{1,9})\.([0-9]{1,9})$'

# $1 < $2 (x.y.z). 형식이 다르면 거짓.
is_older() {
  local a b i
  [[ "$1" =~ $VERSION_RE ]] || return 1
  a=("${BASH_REMATCH[@]:1}")
  [[ "$2" =~ $VERSION_RE ]] || return 1
  b=("${BASH_REMATCH[@]:1}")
  for i in 0 1 2; do
    if ((10#${a[i]} != 10#${b[i]})); then
      ((10#${a[i]} < 10#${b[i]}))
      return
    fi
  done
  return 1
}

orphaned_long_enough() {
  local at
  at="$(cat "$1/.orphaned_at" 2>/dev/null)" || return 1
  [[ "$at" =~ ^[0-9]{13}$ ]] || return 1
  (($(date +%s) - at / 1000 >= KEEP_DAYS * 86400))
}

removed=()
for dir in "$CACHE_DIR"/*/; do
  [ -d "$dir" ] || continue
  name="$(basename "$dir")"
  if is_older "$name" "$CURRENT_VERSION" && orphaned_long_enough "$dir"; then
    rm -rf -- "$dir" && removed+=("$name")
  fi
done

if [ "${#removed[@]}" -gt 0 ]; then
  echo "[kelo] Cleaned old plugin cache: ${removed[*]} (running $CURRENT_VERSION)" >&2
fi

exit 0
