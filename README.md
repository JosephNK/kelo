# kelo

Flutter / Next.js / NestJS / Python / Go용 Claude Code 플러그인 — 프로젝트 셋업, 스크린·BLoC 스캐폴딩, OpenAPI 코드젠, 빌드·배포, TDD·코드리뷰, 컨벤션 관리를 하나로.

## Quick Start

### Claude Code

```bash
# Add marketplace
/plugin marketplace add https://github.com/JosephNK/kelo

# Install plugin
/plugin install kelo@kelo
```

### Codex

Codex에서 이 플러그인을 사용하려면 marketplace를 추가한다.

```bash
codex plugin marketplace add JosephNK/kelo
```

특정 릴리스로 고정하려면:

```bash
codex plugin marketplace add JosephNK/kelo --ref <tag>
```

추가 후 Codex에서 `kelo:commit` skill을 사용할 수 있다.

### Local Development (Plugin Testing)

플러그인 개발 시 로컬에서 직접 테스트하려면:

```bash
# 플러그인 디렉토리에서 직접 실행
claude --plugin-dir .

# 다른 경로에서 실행
claude --plugin-dir /path/to/kelo
```

### Team Setup

Add to your project's `.claude/settings.json` so teammates get the plugin automatically:

```json
{
  "extraKnownMarketplaces": {
    "kelo": {
      "source": {
        "source": "github",
        "repo": "JosephNK/kelo"
      }
    }
  }
}
```

## Supported Frameworks

| Framework   | Stacks (`rules/<framework>/stacks.yaml`)        |
| ----------- | ----------------------------------------------- |
| **Flutter** | freezed, go-router, leaf-kit, easy-localization |
| **Next.js** | tanstack-query, next-proxy                      |
| **NestJS**  | typeorm                                         |
| **Python**  | (없음 — uv 프로젝트 공통 규칙만)                |
| **Go**      | (없음 — Go 모듈 공통 규칙만)                    |

## Setup (`/kelo:setup`)

모든 프레임워크·단일 프로젝트·모노레포를 하나의 커맨드로 셋업하고 동기화합니다. 설정은 프로젝트 루트의 `kelo.yaml` 한 파일입니다.

- `kelo.yaml`이 없으면 framework·워크스페이스·패키지 매니저를 감지해 보여주고, 스택 등을 물어 작성합니다.
- `kelo.yaml`이 있으면 프롬프트 없이 그대로 적용합니다 (재실행 = sync). 단, `graphify` 키가 없으면 사용 여부를 한 번 묻고 `true`/`false`로 기록합니다.
- 실제 작업은 `scripts/kelo.mjs`가 `rules/<framework>/pipeline.yaml`의 단계를 순서대로 실행합니다.

```yaml
# 단일 프로젝트
framework: nextjs        # nextjs | nestjs | flutter | python | go
name: web                # 기본: 디렉터리 이름
stacks: [tanstack-query]
agents: true             # AGENTS.md + CLAUDE.md 생성 (기본 true)
packageManager: pnpm     # 생략하면 매번 감지 (Python만 있으면 uv, Go만 있으면 go)
# entryDir: app          # flutter만 (기본 app)
# orchestration: true    # 오케스트레이션 모드 (아래 참고, 기본: 생략 = 사용 안 함)
# graphify: true         # push 시 지식 그래프 갱신 (아래 참고, 기본: 생략 = 사용 안 함)

# 모노레포 — 루트 kelo.yaml
packageManager: pnpm
# orchestration: { model: opus }   # 루트에만 둘 수 있음
# graphify: true                   # 루트에만 둘 수 있음
workspaces:
  - path: apps/web
    framework: nextjs
    stacks: [tanstack-query]
  - path: apps/api
    framework: nestjs
    stacks: [typeorm]
```

모노레포에서는 워크스페이스별 생성 → 루트에서 install 한 번 → 워크스페이스별 후속 단계 순으로 실행하고, 루트 `.husky/`·`commitlint.config.mjs`는 없을 때만 만듭니다.

### Python

`pyproject.toml`이 있는 uv 프로젝트를 지원합니다. workspace 선언이 없어도 두 단계 아래 폴더까지 찾아 `workspaces` 후보로 보여줍니다. Node는 필요 없습니다.

- **lint** — `.kelo/ruff.toml`(kelo 관리)과 이를 `extend`하는 `ruff.toml`(프로젝트 소유, 없을 때만 생성). 이미 ruff 설정(`[tool.ruff]` 등)이 있으면 건드리지 않고, 연결 방법만 안내합니다.
- **실행** — `sh .kelo/lint.sh [--fix] [파일...]`. ruff는 `uv tool run`으로 고정 버전을 실행하므로 프로젝트의 의존성·`uv.lock`·`.venv`는 바뀌지 않습니다.
- **git hook** — `.githooks/pre-commit`(staged 파일 ruff 검사)과 `.githooks/commit-msg`(Conventional Commits). setup이 이 clone의 `core.hooksPath`를 설정하고, 다른 PC에서는 clone 후 `git config core.hooksPath .githooks`를 한 번 실행합니다. 이미 다른 hook을 쓰고 있으면 바꾸지 않고 안내합니다. husky를 쓰는 저장소에서는 `.husky/pre-commit`에 검사만 추가합니다.
- **문서** — `AGENTS.md`·`docs/CONVENTIONS.md`는 다른 프레임워크와 같습니다. 강제할 폴더 구조가 아직 없어 `ARCHITECTURE.md`는 만들지 않습니다.

### Go

`go.mod`가 있는 Go 모듈을 지원합니다. 감지·git hook은 Python과 같은 방식이고, Node는 필요 없습니다. Python과 Go가 함께 있는 저장소에서는 pre-commit에 검사가 각각 들어갑니다.

- **lint** — `.kelo/golangci.yml`(kelo 관리). golangci-lint 설정은 다른 파일을 상속할 수 없어, 프로젝트 전용 규칙은 `.golangci.yml`(프로젝트 소유, kelo는 만들거나 고치지 않음)에 쓰면 kelo 규칙 다음에 이어서 실행합니다.
- **실행** — `sh .kelo/lint.sh [--fix] [--staged] [파일...]`. `go run`으로 고정 버전을 실행하므로 `go.mod`·`go.sum`은 바뀌지 않습니다. 처음 한 번은 golangci-lint를 내려받아 빌드하느라 오래 걸리고, 이후에는 Go 빌드 캐시를 씁니다.
- **레이어 경계** — 가벼운 헥사고날 구조를 기본으로 강제합니다(depguard). `internal/`의 도메인은 어댑터(`handler/`·`store/`·`client/` 등)와 `net/http`·DB 드라이버를 import할 수 없고, 역할이 다른 어댑터끼리도 import할 수 없습니다. `api/`·`server/`·`repository/`·`postgres/`처럼 흔히 쓰는 다른 이름도 어댑터로 인식합니다. 원본은 `rules/go/base/layers.yaml`, 프로젝트에는 `docs/ARCHITECTURE.md`로 전달됩니다. `internal/` 밖은 검사하지 않습니다.
- **pre-commit** — staged 파일이 든 패키지를 분석하되, 마지막 커밋 이후 바뀐 파일의 위반만 막습니다.

### 오케스트레이션 모드 (`orchestration`)

메인 세션은 분석·설계만 하고 구현은 `kelo:implementer`, 검증은 `kelo:verifier`, 보안 민감 변경의 보안 검증과 요청 시 저장소 보안 감사는 `kelo:security-auditor`(모두 플러그인 포함 서브에이전트)에 위임합니다. 에이전트가 쓰는 외부 도구(verifier: `open-code-review` 플러그인·`ocr` CLI, security-auditor: [security-audit 스킬](https://github.com/cloudflare/security-audit-skill))는 setup이 확인하고, 없으면 사용자 동의를 받아 설치합니다 (`scripts/tool-deps.mjs`). setup이 모든 단계 뒤 루트에서 `scripts/gen-orchestration.mjs`를 실행해 `.claude/rules/kelo-orchestration.md`를 쓰고 `.claude/settings.json`의 `model` 키만 설정합니다 (나머지 키 보존). `.claude/`는 세션을 시작하는 디렉터리 기준이라 모노레포에서도 루트 키입니다.

| 값                 | 효과                                                           |
| ------------------ | -------------------------------------------------------------- |
| (생략)             | 아무것도 하지 않음                                             |
| `true` 또는 `{}`   | 사용, 메인 모델은 기본값(`fable` — 최신 Fable)                 |
| `{ model: opus }`  | 사용, 메인 모델 지정 (별칭 또는 풀 ID)                         |
| `{ model: false }` | 규칙 파일만 — `settings.json`은 건드리지 않음                  |
| `false`            | 해제 — 규칙 파일 삭제, setup이 쓴 `model`이면 이전 값으로 복원 |

새 세션부터 적용되며, `/model`·`claude --model`·`ANTHROPIC_MODEL`이 settings의 `model`보다 우선합니다.

### 지식 그래프 자동 갱신 (`graphify`)

`graphify: true`면 `git push` 때 코드·문서가 바뀐 경우에만 [graphify](https://github.com/Graphify-Labs/graphify) 그래프(`graphify-out/`)를 갱신합니다. setup이 루트에서 `scripts/gen-graphify.mjs`를 실행해 다음을 적용합니다.

- `.husky/pre-push`(Python·Go만 있는 저장소는 `.githooks/pre-push`) — 표시된 블록만 추가하고 기존 내용은 보존합니다. LLM 없이 `graphify update .`를 실행하며, graphify가 없거나 실패해도 push를 막지 않습니다.
- `.claude/rules/kelo-graphify.md` — 코드베이스를 파악할 때 파일 검색 전에 그래프를 먼저 조회하게 합니다. 또 문서 변경이 누적 100줄 이상이면 hook이 `/graphify --update 필요`를 출력하고, push한 Claude 세션이 이어서 실행합니다(세션 사용량 소모). 처음 한 번 `/graphify`로 분석한 PC에서만 동작합니다.
- `.gitignore`에 `graphify-out/`, `.graphifyignore`에 이미지 확장자 — 없을 때만 추가합니다. 그래프는 공유하지 않고 각자 만듭니다.

graphify는 직접 설치합니다: `uv tool install graphifyy && graphify install`. `graphify: false`로 다시 setup하면 hook 블록과 규칙 파일을 지우고, ignore 항목과 그래프는 남깁니다.

setup 후 `node scripts/kelo.mjs doctor -p <프로젝트>`로 워크스페이스별 lint 요약(오류·경고·경계 위반 수, 상위 규칙, 미분류 파일을 폴더별로 묶고 옮길 위치 제안)을 봅니다. `--json`으로 기계 출력. 제안은 `rules/<framework>/doctor.yaml`의 힌트이며 파일을 옮기지는 않습니다.

```bash
node scripts/kelo.mjs detect   -p <dir>                 # 감지 결과(JSON)
node scripts/kelo.mjs validate -p <dir>                 # kelo.yaml 검증
node scripts/kelo.mjs setup    -p <dir> [--dry-run] [--no-install] [--move-app]
```

## Commands

### Flutter — Init & Setup

| Command                       | Description                                                  |
| ----------------------------- | ------------------------------------------------------------ |
| `/kelo:flutter-app-scaffold`  | app.dart, main.dart, router, 다국어 리소스 생성              |
| `/kelo:flutter-android-setup` | build.gradle.kts, AndroidManifest, proguard 설정             |
| `/kelo:flutter-ios-setup`     | pbxproj (4 flavor × 3 build type), xcscheme, Info.plist 설정 |

### Flutter — Development

| Command                            | Description                                           |
| ---------------------------------- | ----------------------------------------------------- |
| `/kelo:flutter-create-bloc-screen` | Screen + BLoC + View + DI + Route 보일러플레이트 생성 |
| `/kelo:flutter-design`             | 새 화면·위젯 디자인 컨셉 (+ `--plan` 구현 계획)       |
| `/kelo:flutter-openapi-gen`        | OpenAPI 3.x → BuiltValue 모델 + Dio 서비스 코드 생성  |
| `/kelo:flutter-create-package`     | 모노레포 워크스페이스 패키지 생성                     |

### Flutter — Quality

| Command                   | Description                |
| ------------------------- | -------------------------- |
| `/kelo:flutter-build-fix` | 빌드/분석 에러 점진적 수정 |

### Flutter — Build & Deploy

| Command                                | Description                                                    |
| -------------------------------------- | -------------------------------------------------------------- |
| `/kelo:flutter-build-deploy`           | APK / AppBundle / IPA 빌드 (flavor: production/staging/dev/qa) |
| `/kelo:flutter-android-keystore-info`  | 키스토어 인증서 정보 조회                                      |
| `/kelo:flutter-android-signing-report` | 키스토어 alias별 서명 정보                                     |
| `/kelo:flutter-android-verify-apk`     | APK 서명 검증                                                  |

### Flutter — Maintenance

| Command                             | Description                       |
| ----------------------------------- | --------------------------------- |
| `/kelo:flutter-update-dependencies` | pub.dev 패키지 최신 버전 업데이트 |

### Cross-Framework

| Command                   | Description                                                           |
| ------------------------- | --------------------------------------------------------------------- |
| `/kelo:prd`               | 시장·트렌드(last30days)·기술 스펙(context7) 조사 → `docs/PRD.md` 초안 |
| `/kelo:commit`            | 변경 분석 → 한국어 커밋 메시지 자동 생성 (3개 후보)                   |
| `/kelo:check-conventions` | 브랜치 변경 파일을 CONVENTIONS.md 팀 결정과 대조                      |
| `/kelo:typeorm-migration` | TypeORM 마이그레이션 SQL 생성 (dev/prod 분리)                         |
| `/kelo:update-plugin-ref` | `flutter_leaf_kit` git ref 일괄 업데이트                              |

## Generator Scripts

`/kelo:setup` 외에 개별 스크립트로도 실행 가능합니다.

```bash
# Agents, Architecture, Conventions
./scripts/gen-agents.mjs <framework> -p /path/to/project -n "Project Name"
./scripts/gen-architecture.mjs <framework> -p /path/to/project
./scripts/gen-conventions.mjs <framework> -p /path/to/project --with stack1,stack2

# Husky hooks (all frameworks)
# - .husky/pre-commit, .husky/commit-msg 생성
# - package.json에 husky/lint-staged/@commitlint devDeps + scripts.prepare 주입
./scripts/gen-husky.mjs <framework> -p /path/to/project [-entry <dir>] [--monorepo-root <dir>]

# Commitlint config (Conventional Commits + 프로젝트 허용 타입)
./scripts/gen-commitlint.mjs -p /path/to/project

# Orchestration mode (.claude/rules/kelo-orchestration.md + settings.json model)
./scripts/gen-orchestration.mjs -p /path/to/project [--model <id> | --no-model]
./scripts/gen-orchestration.mjs -p /path/to/project --remove

# graphify (pre-push 그래프 갱신 + .claude/rules/kelo-graphify.md + ignore 항목)
./scripts/gen-graphify.mjs -p /path/to/project [--hooks-dir .githooks] [--remove]

# Python (ruff 규칙) / Go (golangci-lint 규칙) / 저장소 git hook
./scripts/python/gen-ruff.mjs -p /path/to/project
./scripts/go/gen-golangci.mjs -p /path/to/project
./scripts/gen-githooks.mjs -p /path/to/repo --hooks-dir .githooks --project <python|go>:<path>...

# TypeScript (Next.js / NestJS)
./scripts/typescript/gen-eslint.mjs <framework> -p /path/to/project
./scripts/typescript/gen-tsconfig.mjs <framework> -p /path/to/project --with stack1
```

## Convention System

모듈러 컨벤션 조합 방식:

1. `rules/<framework>/base/conventions.md` — 프레임워크 공통 규칙
2. `rules/<framework>/<stack>/conventions.md` — 스택별 추가 규칙
3. `gen-conventions.mjs`가 선택된 스택을 순서대로 concat → 최종 CONVENTIONS.md 생성

### 새 스택 추가

1. `rules/<framework>/stacks.yaml`에 등록 (`description`, Flutter lint 패키지가 있으면 `lintPackage`)
2. 스택 디렉터리에 산출물 파일을 둔다 — 파일이 있는 것만 적용된다

```
rules/<framework>/<stack-name>/
├── conventions.md          # 컨벤션 규칙
└── tsconfig.patch.json     # TSConfig 패치 (필요 시)
```

ESLint 규칙에는 스택이 없습니다. 특정 라이브러리 전용 규칙도 `rules/<framework>/base/eslint-rules/`에 둡니다
(미사용 패키지의 import 금지·없는 파일의 ignore는 무해).

## ESLint 설정 패키지 (Next.js / NestJS)

lint 규칙과 조립 로직은 npm 패키지로 배포되고, 소비 프로젝트는 설치 + 짧은 참조만 갖습니다.

| 패키지                      | 소스            | 제공                                                           |
| --------------------------- | --------------- | -------------------------------------------------------------- |
| `eslint-config-kelo-nextjs` | `rules/nextjs/` | `nextjs()` factory, `./stylelint`, `kelo-lint-nextjs` CLI      |
| `eslint-config-kelo-nestjs` | `rules/nestjs/` | `nestjs()` factory, `kelo-lint-nestjs` / `kelo-check-i18n` CLI |

ESLint는 9.30.0 이상이 필요합니다 — factory가 모든 블록에 `basePath: root`를 붙여 `files`·`ignores`를 실행 cwd와 무관하게 프로젝트 루트 기준으로 매칭합니다. 미만이면 factory가 에러를 내고, `/kelo:setup`의 peers 단계가 `eslint@^9.30.0`으로 올립니다.

소비 프로젝트 구성 (`/kelo:setup`이 생성):

```js
// eslint.config.mjs — kelo 관리 (/kelo:setup마다 덮어씀, 직접 수정은 hook이 차단)
import { nestjs } from "eslint-config-kelo-nestjs";
import projectConfig from "./eslint.project.config.mjs";
export default nestjs({ root: import.meta.dirname, project: projectConfig });
```

- `kelo.lint.json` — 프로젝트 소유. 프로젝트별 확장 `boundaryElements` / `boundaryRules` / `boundaryIgnores` / `ignores` + 추가 금지 목록 (setup이 보존)
  - 추가 금지 목록(base 목록 뒤에 추가만): NestJS `frameworkBannedPackages`·`infraBannedPackages`(외부 I/O 패키지 — 정적·동적 import 금지, 전역 `fetch`도 금지), Next.js `domainBannedPackages`(`src/domain/**`)·`restrictedPatterns`(전역 import 패턴). NestJS의 외부 I/O 금지는 model·port·exception·service·module common·`src/common/constants`·controller·dto에 적용되고 provider·strategy는 제외. Next.js는 HTTP 클라이언트 import·`fetch`를 `src/http/`(hook·mapper 제외), Route Handler, `src/proxy.ts`에서만, DB 드라이버·ORM은 `src/db/`와 `src/http/*/{repository,factory}.ts`에서만 허용한다.
  - `boundaryElements` 항목에 `capture: ["module"]`을 주면 base 모듈 레이어처럼 모듈 레이어가 된다 (`pattern`의 `**`/`*`가 모듈 이름). `boundaryRules` 항목의 `scope: "module"`은 모듈 레이어 대상을 같은 모듈로 한정하고, `scope: "cross-module"`이나 `scope` 없음은 어느 모듈이든 허용한다.
- `eslint.project.config.mjs` — 사용자 소유. 새 규칙·플러그인 **추가만** 허용. kelo 규칙/settings 재정의, `linterOptions`, 전역 ignores는 로드 시 에러
- inline `eslint-disable` 주석은 무시됩니다 (`noInlineConfig`)
- `kelo-lint-<framework>` — 프로젝트 `eslint.config.mjs`를 무시하고 패키지 규칙으로 검사. `scripts.lint`(eslint 기반 `lint:ci`/`lint:fix` 포함)와 lint-staged가 모두 이 CLI로 통일됩니다. 경로/`--ignore-pattern` 인자는 `kelo.lint.json`의 `ignores`로 옮깁니다. 에디터 실시간 표시는 `eslint.config.mjs`가 담당합니다. CI에서는 `--cache --cache-location <path> --cache-strategy content`로 바뀐 파일만 다시 검사할 수 있습니다 (캐시는 파일 단위라 다른 파일의 타입·import 변경으로 생기는 위반은 놓칠 수 있으니, 캐시 없는 전체 검사를 한 곳에 남겨 둡니다)

배포는 **npm 레지스트리**입니다: `./deploy.mjs`(버전 범프 + 태그 + `npm publish` + GitHub Release) → 소비 프로젝트는 `package.json`에 플러그인과 같은 정확한 버전(`"eslint-config-kelo-<fw>": "<ver>"`)을 쓰고, `/kelo:setup`으로 버전을 올립니다.

## Project Preferences (NestJS)

NestJS 소비 프로젝트의 `package.json`에 `kelo-rules` 객체를 두면 일부 lint 동작을 토글할 수 있습니다. 값은 ESLint config 로드 시점에 평가되므로 **`/kelo:setup` 재실행 없이** 다음 ESLint 실행부터 반영됩니다.

```json
{
  "kelo-rules": {
    "pathAliasCheck": false
  }
}
```

| Key              | 기본값 | 효과 (`false` 시)                                                                    |
| ---------------- | ------ | ------------------------------------------------------------------------------------ |
| `pathAliasCheck` | `true` | 모든 레이어에서 상대 parent import(`../**`) 차단 룰 OFF — `@/*` path alias 강제 해제 |

> 옵션을 추가하지 않거나 객체 자체를 두지 않으면 모든 검사가 활성된 기본값으로 동작합니다.
