# kelo-graphify-start — /kelo:setup이 관리 (끄려면 kelo.yaml에 graphify: false)
# 코드·문서가 바뀌었을 때만 로컬 그래프(graphify-out/)를 갱신한다. LLM은 쓰지 않고, 실패해도 push를 막지 않는다.
(
  export PATH="$HOME/.local/bin:$PATH" # GUI git 클라이언트는 이 경로를 모를 수 있다
  command -v graphify >/dev/null 2>&1 || {
    echo "graphify 미설치, 그래프 갱신 건너뜀 (설치: uv tool install graphifyy)"
    exit 0
  }

  # 마지막 갱신 커밋 이후의 변경을 본다 (stdin은 뒤따르는 hook 몫이라 읽지 않는다)
  graph_marker=graphify-out/.kelo_graph_commit
  if [ -f graphify-out/graph.json ] && [ -f "$graph_marker" ] &&
    git diff --quiet "$(cat "$graph_marker")" HEAD -- \
      '*.ts' '*.tsx' '*.js' '*.jsx' '*.mjs' '*.cjs' '*.dart' '*.py' '*.pyi' '*.kt' '*.swift' '*.java' '*.sql' \
      '*.md' '*.mdx' '*.json' '*.yaml' '*.yml' '*.toml' 2>/dev/null; then
    echo "graphify: 코드·문서 변경 없음, 건너뜀"
  else
    echo "graphify: 그래프 갱신"
    if GRAPHIFY_BACKEND=none graphify update . </dev/null >/dev/null 2>&1; then
      git rev-parse HEAD >"$graph_marker"
    else
      echo "graphify: 갱신 실패 (push는 계속)"
    fi
  fi

  # 문서 의미 분석은 LLM이 필요해 안내만 한다. 첫 분석으로 기준 커밋이 기록된 뒤부터 동작한다.
  semantic_marker=graphify-out/.kelo_semantic_commit
  [ -f "$semantic_marker" ] || exit 0
  if stat=$(git diff --numstat "$(cat "$semantic_marker")" HEAD -- '*.md' '*.mdx' 2>/dev/null); then
    lines=$(printf '%s\n' "$stat" | awk '{ n += $1 + $2 } END { print n + 0 }')
    [ "$lines" -lt 100 ] || echo "graphify: 문서 변경 누적 ${lines}줄: /graphify --update 필요"
  else
    echo "graphify: 의미 분석 기준 커밋을 찾을 수 없음: /graphify --update 필요"
  fi
) || true
# kelo-graphify-end
