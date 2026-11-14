// =============================================================================
// Kelo Next.js ESLint shareable config — factory
// -----------------------------------------------------------------------------
// 소비 프로젝트의 eslint.config.mjs:
//
//   import { nextjs } from "eslint-config-kelo-nextjs";
//   import projectConfig from "./eslint.project.config.mjs";
//   export default nextjs({ root: import.meta.dirname, project: projectConfig });
//
// 프로젝트별 확장(boundary element/rule/ignore, 전역 ignore, 추가 금지 목록)은
// `<root>/kelo.lint.json`에서 읽는다. 블록 순서는 뒤가 앞을 override하므로
// 아래 조립 순서를 바꾸지 않는다.
// =============================================================================

import {
  baseBoundaryElements,
  baseBoundaryIgnores,
  baseBoundaryRules,
  baseConfig,
  baseCustomRules,
  baseFileSizeRules,
  baseDomainBannedPackages,
  baseDbPackages,
  baseHttpClientPackages,
  baseIgnores,
  importResolverSettings,
  baseRestrictedPatterns,
  baseRestrictedSyntax,
  baseServerComponentRules,
  buildArchitectureBoundaries,
  buildImportCycleRules,
  buildDomainPurity,
  buildIoLocationRestrictions,
  buildRestrictedImports,
  orderBoundaryElements,
} from "./base/eslint.rules.mjs";
import {
  assertEslintVersion,
  assertProjectConfig,
  loadLintConfig,
  lockInlineConfigBlock,
  projectIgnoresBlock,
  withBasePath,
} from "./lib/factory-helpers.mjs";

/** kelo.lint.json에서 nextjs가 추가로 받는 금지 목록 키 (추가만, 기존 목록 제거 불가). */
const NEXTJS_LINT_CONFIG_KEYS = ["domainBannedPackages", "restrictedPatterns"];

/**
 * kelo 관리 블록만 조립한다 (project override/ignore 제외).
 * `nextjs()`와 CLI(`kelo-lint-nextjs`)가 공유한다.
 */
function buildKeloBlocks(root, lintConfig) {
  // resolver의 tsconfig 경로를 root 기준 절대 경로로 — 실행 cwd와 무관하게 `@/*` alias를 푼다.
  // boundaries·import/no-cycle 블록에 같은 값을 넘긴다.
  const resolverSettings = importResolverSettings(root);
  // 전역 + 도메인 순수성 양쪽에서 공통으로 사용되는 import 금지 패턴
  const allRestrictedPatterns = [
    ...baseRestrictedPatterns,
    ...(lintConfig.restrictedPatterns ?? []),
  ];

  return [
    // [1] 베이스 (Next.js + TS + Prettier + SonarJS + 공통 스타일)
    ...baseConfig,

    // [2] tsconfigRootDir를 소비 프로젝트 루트로 재지정
    {
      files: ["**/*.{ts,tsx}"],
      languageOptions: {
        parserOptions: {
          tsconfigRootDir: root,
        },
      },
    },

    // [3] 전역 import 제한 (base + kelo.lint.json)
    ...buildRestrictedImports(allRestrictedPatterns),

    // [4] 도메인 순수성 — 프레임워크/브라우저 글로벌 차단
    ...buildDomainPurity(
      [...baseDomainBannedPackages, ...(lintConfig.domainBannedPackages ?? [])],
      allRestrictedPatterns,
    ),

    // [4-1] I/O 위치 제한 — HTTP 클라이언트·fetch는 src/http(hook·mapper 제외)·route.ts·proxy.ts,
    //       DB 패키지는 src/db·repository·factory에서만 (domain은 [4]가 담당 — 범위가 겹치지 않게 제외)
    ...buildIoLocationRestrictions(
      baseHttpClientPackages,
      baseDbPackages,
      allRestrictedPatterns,
    ),

    // [5] AST selector 기반 금지 구문 (warn) — [6]이 src/app/**에서 같은 규칙을 다시 선언하므로
    //     baseServerComponentRules가 이 선택자를 포함해 error로 이어받는다
    {
      rules: {
        "no-restricted-syntax": ["warn", ...baseRestrictedSyntax],
      },
    },

    // [6] Server Component 전용 — src/app/** 에서 Hook 호출 금지 + [5] 선택자 (error)
    ...baseServerComponentRules,

    // [7] 아키텍처 경계 — base + kelo.lint.json 확장
    // catch-all(`fallback: true`)은 프로젝트 element 뒤로 — first-match라 앞에 두면 가려진다
    ...buildArchitectureBoundaries(
      orderBoundaryElements([
        ...baseBoundaryElements,
        ...(lintConfig.boundaryElements ?? []),
      ]),
      [...baseBoundaryRules, ...(lintConfig.boundaryRules ?? [])],
      [...baseBoundaryIgnores, ...(lintConfig.boundaryIgnores ?? [])],
      root,
      resolverSettings,
    ),

    // [8] 프로젝트 공용 custom 룰 (conventions.md 강제)
    ...baseCustomRules,

    // [8-1] 파일 크기 제한 (800줄, warn)
    ...baseFileSizeRules,

    // [8-2] 순환 의존성 감지 (warn)
    ...buildImportCycleRules(resolverSettings),
  ];
}

/**
 * Next.js ESLint flat config를 만든다.
 *
 * @param {object} options
 * @param {string} options.root 소비 프로젝트 루트 (`import.meta.dirname`)
 * @param {import("eslint").Linter.Config[]} [options.project]
 *   `eslint.project.config.mjs` — 새 규칙 추가만 허용, kelo 규칙 변경 시 에러
 */
export function nextjs({ root, project = [] } = {}) {
  if (!root) {
    throw new Error(
      "[kelo] nextjs({ root })가 필요합니다 — eslint.config.mjs에서 `root: import.meta.dirname`을 전달하세요.",
    );
  }
  assertEslintVersion();
  const lintConfig = loadLintConfig(root, NEXTJS_LINT_CONFIG_KEYS);
  const keloBlocks = buildKeloBlocks(root, lintConfig);
  assertProjectConfig(project, keloBlocks);

  // 모든 블록의 files·ignores를 프로젝트 루트 기준으로 (실행 cwd·`-c` 경로와 무관).
  // 프로젝트 블록도 root 기준으로 쓰인 경로라 같이 붙이되, 직접 basePath를 쓴 블록은 그대로 둔다.
  return withBasePath(
    [
      ...keloBlocks,

      // 프로젝트 전용 추가 규칙 (eslint.project.config.mjs)
      ...project,

      // inline disable 주석 무시
      lockInlineConfigBlock,

      // [9] 전역 ignore (빌드 산출물 등) + kelo.lint.json `ignores`
      baseIgnores,
      ...projectIgnoresBlock(lintConfig.ignores),
    ],
    root,
  );
}
