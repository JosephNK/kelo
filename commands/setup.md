---
description: Set up or sync Kelo (Next.js / NestJS / Flutter / Python / Go, single project or monorepo) from kelo.yaml
argument-hint: "[project-path]"
---

# Kelo Setup

프로젝트(또는 모노레포)에 Kelo 문서·lint 설정·husky 훅을 적용합니다. 처음 실행이든 재실행이든 같은 커맨드입니다 — 설정은 프로젝트 루트의 `kelo.yaml`에 있고, 실제 작업은 `scripts/kelo.mjs`가 `rules/<framework>/pipeline.yaml` 순서대로 수행합니다.

## Arguments

**$ARGUMENTS**

- `[project-path]` (선택): 대상 디렉터리 (예: `apps/web`). 생략 시 현재 디렉터리.

## 1. 준비

```bash
KELO_DIR="${CLAUDE_PLUGIN_ROOT}"
[ -d "$KELO_DIR/node_modules/yaml" ] || (cd "$KELO_DIR" && npm install --silent)
PROJECT_ROOT="$(cd "${PROJECT_PATH:-.}" && pwd)"   # PROJECT_PATH = 인자 (없으면 cwd)
```

## 2. `kelo.yaml` 확인

`$PROJECT_ROOT/kelo.yaml`이 **있으면** 그대로 쓰고 3단계로 갑니다. 단, 최상위에 `graphify` 키가 없으면 그 전에 한 번만 묻습니다:

```bash
grep -qE '^graphify[[:space:]]*:' "$PROJECT_ROOT/kelo.yaml" || echo "graphify 키 없음"
```

- AskUserQuestion으로 graphify 사용 여부를 묻습니다 (설명은 아래 신규 작성 항목과 같음).
- 답을 최상위에 `graphify: true` 또는 `graphify: false`로 추가합니다. 아니오도 `false`로 기록해 다음 setup에서 다시 묻지 않습니다. 모노레포는 `workspaces` 항목 안이 아니라 `workspaces:` 앞에 넣습니다. 기존 내용과 주석은 바꾸지 않습니다.
- 추가 후 아래 `validate`로 확인합니다. 질문할 수 없는 환경(비대화형)이거나 답을 받지 못하면 파일을 고치지 않고 진행합니다.
- 다른 키는 없어도 묻지 않습니다.

**없으면** 감지 결과를 받아 사용자에게 확인한 뒤 작성합니다:

```bash
node "$KELO_DIR/scripts/kelo.mjs" detect -p "$PROJECT_ROOT"
```

출력(JSON)의 `mode`에 따라:

- `single` — `project.framework`(감지 실패 시 `null`)를 보여주고 확정받습니다. 이어서 `stacks[<framework>]` 목록을 **설명과 함께 전부** 보여주고 선택받습니다(복수 선택, 없어도 됨). `name`(기본: `project.name`), AGENTS.md 생성 여부(기본: 예), Flutter면 `entryDir`(기본: `project.entryDir`)를 확인합니다.
- Python(`pyproject.toml`)과 Go(`go.mod`)는 스택이 없어 스택 질문을 건너뜁니다. 저장소에 Python만 있으면 `packageManager`는 `uv`, Go만 있으면 `go`로 고정이라 묻지 않습니다. 둘만 함께 있으면 생략합니다.
- `workspaces` — `workspaces` 후보 목록을 보여주고 포함할 워크스페이스와 framework를 확정받은 뒤, 워크스페이스마다 위와 같이 스택·이름·AGENTS 여부(·entryDir)를 받습니다.
- `packageManager`는 감지값을 보여주고 다르면 고칩니다.
- 오케스트레이션 모드 사용 여부(기본: 아니오 — 키 생략)를 묻습니다. 메인 세션이 분석·설계만 하고 구현·검증은 `kelo:implementer` / `kelo:verifier`에 위임하는 모드입니다. 사용하면 메인 세션 모델(기본: `fable` — 최신 Fable을 따름, 별칭 `opus` 등이나 버전 고정 풀 ID 가능)을 확인합니다. 루트 설정이라 모노레포에서도 워크스페이스가 아닌 최상위에 둡니다.
- graphify 사용 여부(기본: 아니오)를 묻고 `graphify: true` 또는 `false`로 기록합니다. `git push` 때 코드·문서가 바뀌었으면 로컬 지식 그래프(`graphify-out/`)를 갱신하는 pre-push hook과, Claude가 파일 검색 전에 그래프를 먼저 조회하게 하는 규칙을 추가합니다. 이것도 루트 설정입니다.

질문은 AskUserQuestion으로 합니다. 확정된 값으로 `kelo.yaml`을 작성하고 내용을 보여줍니다:

```yaml
# 단일 프로젝트
framework: nextjs        # nextjs | nestjs | flutter | python | go
name: web
stacks: [tanstack-query]
agents: true
packageManager: pnpm     # 생략하면 매번 감지
# entryDir: app          # flutter만
# orchestration: true    # 오케스트레이션 모드 (기본 모델) | { model: opus } | false = 해제
# graphify: true         # push 시 지식 그래프 갱신 | false = 해제

# 모노레포 — 루트 kelo.yaml
packageManager: pnpm
# orchestration: { model: opus }   # 루트에만 (워크스페이스 항목에는 둘 수 없음)
# graphify: true                   # 루트에만
workspaces:
  - path: apps/web
    framework: nextjs
    stacks: [tanstack-query]
  - path: apps/api
    framework: nestjs
    stacks: [typeorm]
```

작성 후 검증합니다 (에러면 메시지대로 고친 뒤 다시):

```bash
node "$KELO_DIR/scripts/kelo.mjs" validate -p "$PROJECT_ROOT"
```

## 3. 실행

```bash
node "$KELO_DIR/scripts/kelo.mjs" setup -p "$PROJECT_ROOT"
```

- **`app/ 이 있고 src/app/ 이 없습니다`** 에러(Next.js): kelo 규칙은 `src/app/`을 가정합니다. 사용자에게 이동 동의를 받은 경우에만 `--move-app`을 붙여 다시 실행합니다 (`git mv`로 이력 보존). 이동 후 `tsconfig.json` `paths`(`@/*` → `./src/*`)와 상대 import를 확인하도록 안내합니다.
- 실행 계획만 보려면 `--dry-run`, 의존성 설치를 건너뛰려면 `--no-install`.
- 단계 실패 시 출력된 단계·메시지를 그대로 보고하고 중단합니다.

## 3-1. 외부 도구

kelo 커맨드·에이전트가 쓰는 외부 도구가 이 PC에 있는지 확인합니다. `kelo.yaml`에 `orchestration`이 켜져 있으면(`false`·생략이 아니면) `--scope setup,orchestration`, 아니면 `--scope setup`으로 실행합니다.

```bash
node "$KELO_DIR/scripts/tool-deps.mjs" -p "$PROJECT_ROOT" --scope setup[,orchestration] --json
```

| id                        | scope         | 쓰는 곳                      | 설치 방식                                                   |
| ------------------------- | ------------- | ---------------------------- | ----------------------------------------------------------- |
| `context7-plugin`         | setup         | `/kelo:prd` (기술 스펙 조사) | `claude plugin install`                                     |
| `open-code-review-plugin` | orchestration | verifier (OCR delegate 리뷰) | `claude plugin` (사용자 범위)                               |
| `ocr-cli`                 | orchestration | verifier (위 스킬이 호출)    | `npm install -g`                                            |
| `security-audit-skill`    | orchestration | security-auditor             | 원본 저장소를 받아 `~/.claude/skills/security-audit`에 복사 |

- `installed: false`(또는 확인 실패한 `null`)인 항목이 있으면 무엇에 쓰이는지와 함께 보여주고, 설치할 항목을 사용자에게 **복수 선택**으로 받습니다. 사용자 PC에 전역 설치되므로 동의 없이 설치하지 않습니다. 고르지 않은 항목은 그 도구를 쓰는 단계가 건너뛰어진다고 알립니다 (verifier: OCR 리뷰, security-auditor: 보안 검증 전체, `/kelo:prd`: 기술 스펙 조사)
- 고른 항목만 설치합니다:

  ```bash
  node "$KELO_DIR/scripts/tool-deps.mjs" -p "$PROJECT_ROOT" --install <id...>
  ```

- 실패한 항목은 출력된 수동 설치 명령을 그대로 안내합니다 (`npm install -g` 권한 오류 등). 설치한 플러그인·스킬은 `/reload-plugins` 또는 새 세션부터 적용됩니다
- **context7 인증**: 결과에 `action`이 있거나(`auth: needs-auth`) context7을 방금 설치했으면, `/reload-plugins` 후 `/mcp`에서 `plugin:context7:context7`을 골라 인증하라고 안내합니다. `auth: unknown`이면 같은 방법으로 상태를 확인하라고 안내합니다
- implementer의 `/simplify`는 Claude Code 내장이라 확인하지 않습니다. `last30days`는 `/kelo:prd`가 처음 쓸 때 설치합니다

## 4. 확인 (Flutter)

`dart pub get` 후 `pubspec.lock` 변경이 `kelo_analysis`(+ `crypto`·`yaml` 정도)에 그쳤는지 확인합니다. 관련 없는 패키지가 대량으로 바뀌었으면 lock을 커밋된 상태로 되돌리고 원인을 해결한 뒤 `dart pub get`을 **한 번에** 다시 실행합니다 (`pub upgrade` 금지).

```bash
git diff -- '*pubspec.lock' | grep -E '^[-+]    version:' | wc -l
```

## 4-1. 확인 (Python·Go)

출력의 `Note:` 줄을 빠짐없이 전합니다.

- 기존 ruff 설정이 있어 kelo 규칙이 적용되지 않은 경우: 안내된 `extend` 추가 여부를 사용자에게 묻고, 동의한 경우에만 고칩니다.
- Go에 기존 `.golangci.*`가 있는 경우: kelo 규칙과 프로젝트 설정이 차례로 모두 실행된다고 알립니다.
- Go는 `internal/`에 레이어 경계(docs/ARCHITECTURE.md)가 기본으로 적용됩니다. 기존 프로젝트에서 `depguard` 위반이 나오면 진단 결과로 보고하고, 파일 이동은 사용자 확인 후에만 합니다. `go.mod`의 모듈 이름을 바꾸면 setup을 다시 실행해야 합니다.
- 기존 git hook이 있어 `core.hooksPath`를 바꾸지 않은 경우: kelo hook이 아직 동작하지 않는다고 알립니다.
- hook을 켰으면, 다른 PC에서는 clone 후 `git config core.hooksPath .githooks`를 한 번 실행해야 한다고 알립니다.
- 기존 코드는 자동으로 고치거나 포맷하지 않습니다. 6단계 진단 결과를 보고하고, `sh .kelo/lint.sh --fix`는 사용자가 원할 때만 실행합니다.

## 5. 보고

`kelo.mjs` 출력의 단계별 결과를 요약합니다. 생성물 소유 구분:

- **kelo 관리 (매번 재생성)**: `AGENTS.md`(+ `@AGENTS.md`를 import하는 `CLAUDE.md`), `docs/{ARCHITECTURE,CONVENTIONS}.md`, `eslint.config.mjs`, `stylelint.config.mjs`, `prettier.config.mjs`, `.husky/*`, `commitlint.config.mjs`, `analysis_options.yaml`, `.kelo/plugins/**`, `.kelo/ruff.toml`(Python)·`.kelo/golangci.yml`(Go)·`.kelo/lint.sh`(Python·Go), `.claude/rules/kelo-orchestration.md`(`orchestration` 사용 시), `.claude/rules/kelo-graphify.md`(`graphify` 사용 시)
- **`.githooks/*`(Python·Go)**: kelo 블록만 관리하고 나머지 내용은 보존합니다.
- **`.husky/pre-push`(Python·Go만 있으면 `.githooks/pre-push`)·`.gitignore`·`.graphifyignore`**: `graphify` 사용 시 kelo 블록·항목만 추가하고 나머지 내용은 보존합니다.
- **`.claude/settings.json`**: `orchestration` 사용 시 `model` 키만 관리하고 나머지 키·순서는 보존합니다.
- **프로젝트 소유 (없을 때만 생성)**: `kelo.yaml`, `kelo.lint.json`, `eslint.project.config.mjs`, `ruff.toml`(Python), `.golangci.yml`(Go, kelo가 만들지 않음), `AGENTS.PROJECT.md`, `docs/CONVENTIONS.PROJECT.md`
- 모노레포 루트의 `.husky/`·`commitlint.config.mjs`는 **없을 때만** 생성합니다.

`orchestration` 단계가 실행됐다면 함께 안내합니다:

- 규칙 파일과 `model`은 세션 시작 시 로드되므로 **새 세션부터** 적용됩니다.
- `/model`, `claude --model`, `ANTHROPIC_MODEL`이 settings의 `model`보다 우선합니다.
- `kelo:implementer` / `kelo:verifier` / `kelo:security-auditor`는 플러그인에 포함되어 있고 에이전트 정의의 모델로 실행됩니다.
- 3-1단계에서 설치하지 않은 도구가 있으면, 그 도구를 쓰는 단계가 건너뛰어진다는 점을 다시 알립니다.
- `orchestration: false`로 바꿔 setup을 다시 실행하면 규칙 파일을 지우고, `model`이 setup이 쓴 값 그대로일 때만 이전 값으로 복원합니다 (이전 값이 없었으면 키를 지우고, 그 뒤 바뀐 `model`은 그대로 둡니다).

`graphify` 단계가 실행됐다면(`true`) 함께 안내합니다:

- `command -v graphify`로 확인해 없으면 설치 명령(`uv tool install graphifyy && graphify install`)을 안내합니다. 동의 없이 설치하지 않습니다. 없어도 push는 됩니다.
- 코드 구조·문서 제목은 다음 push부터 자동 갱신됩니다. 문서 의미 분석 안내는 저장소 루트에서 `/graphify`를 한 번 실행한 뒤부터 켜지며, 첫 실행은 문서 전체가 대상이라 사용량이 큽니다.
- 규칙 파일은 **새 세션부터** 적용됩니다.
- `graphify: false`로 바꿔 setup을 다시 실행하면 hook 블록과 규칙 파일을 지웁니다 (ignore 항목과 그래프는 남김).

## 6. 진단

setup 결과를 lint로 확인합니다. 오류·경고·경계 위반 수, 상위 규칙, 미분류 파일(폴더별 + 옮길 위치 제안)을 요약해 보고합니다. 제안대로 파일을 옮기는 것은 사용자 확인 후에만 합니다.

```bash
node "$KELO_DIR/scripts/kelo.mjs" doctor -p "$PROJECT_ROOT"
```
