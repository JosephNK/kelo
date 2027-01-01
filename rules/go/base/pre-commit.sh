# kelo-go-start — /kelo:setup이 관리
# staged Go 파일을 프로젝트별 kelo 규칙(golangci-lint)으로 검사한다.
(
  cd "$(git rev-parse --show-toplevel)" || exit 1
  status=0
  for project in {{PROJECTS}}; do
    prefix=
    [ "$project" = . ] || prefix=$project
    staged() {
      git diff --cached --name-only -z --diff-filter=ACMR ${prefix:+"--relative=$prefix"} -- \
        "${prefix:+$prefix/}*.go"
    }
    [ -n "$(staged | tr '\0' '\n')" ] || continue
    staged | (cd "$project" && xargs -0 sh .kelo/lint.sh --staged) || {
      echo "kelo: $project golangci-lint 검사 실패 — 자동 수정: (cd $project && sh .kelo/lint.sh --fix)" >&2
      status=1
    }
  done
  exit $status
) || exit 1
# kelo-go-end
