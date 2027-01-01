# kelo-commit-msg-start — /kelo:setup이 관리
# Conventional Commits 검사 — Node 없이 commitlint 설정(rules/common/commitlint.config.mjs)의 핵심 규칙만 본다.
(
  subject=$(grep -v '^#' "$1" | sed '/^[[:space:]]*$/d' | head -n 1)
  case "$subject" in
    "Merge "* | "Revert "* | "fixup! "* | "squash! "* | "amend! "*) exit 0 ;;
  esac
  fail() {
    echo "kelo: 커밋 메시지 형식 오류 — $1" >&2
    echo "  현재: $subject" >&2
    echo "  예시: feat: 로그인 화면 추가 / fix(api): null 체크 누락 수정" >&2
    exit 1
  }
  matches() { printf '%s\n' "$subject" | LC_ALL=C grep -Eq "$1"; }

  matches '^({{TYPES}})(\([^()]+\))?!?: [^ ]' ||
    fail "'type: 제목' 형식이어야 합니다 (type: {{TYPES}})"
  matches '^[^:]*: [A-Z]' && fail "영문 제목은 소문자로 시작해야 합니다"
  matches '\.$' && fail "제목 끝에 마침표를 쓰지 않습니다"
  # 글자 수 = UTF-8 연속 바이트를 뺀 바이트 수 (sh·로캘과 무관하게 한글을 1자로 센다)
  length=$(printf '%s' "$subject" | LC_ALL=C tr -d '\200-\277' | wc -c)
  [ "$length" -le {{MAX_LENGTH}} ] || fail "첫 줄은 {{MAX_LENGTH}}자 이하여야 합니다"
  exit 0
) || exit 1
# kelo-commit-msg-end
