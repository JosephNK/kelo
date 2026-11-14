import { defineConfig } from "eslint/config";

import { baseRestrictedPatterns } from "../settings/restricted-patterns.mjs";
import { anchorPackagePatterns } from "./anchor-package-patterns.mjs";

const TEST_FILES = [
  "**/*.test.ts",
  "**/*.test.tsx",
  "**/*.spec.ts",
  "**/*.spec.tsx",
];
const REPOSITORY_FACTORY = [
  "src/http/*/repository.ts",
  "src/http/*/factory.ts",
];
const HOOK_MAPPER = ["src/http/*/hook.ts", "src/http/*/mapper.ts"];

const OUTSIDE_HTTP_MESSAGE =
  "HTTP calls belong in src/http — load data through src/http/<feature>/ repository/factory/hook (Route Handlers in src/app/**/route.ts may call fetch).";
const HOOK_MAPPER_MESSAGE =
  "hook.ts/mapper.ts must not call HTTP directly — hooks call the service from factory.ts; HTTP calls belong in repository.ts.";
const DB_MESSAGE =
  "DB drivers/ORMs belong in src/db (driver wrapper) and src/http/<feature>/repository.ts·factory.ts.";

/** 패키지 group 목록 → no-restricted-imports(전역 패턴 포함) + 동적 import 규칙. */
function packageRules(restrictedPatterns, groups) {
  return {
    // 전역 선언을 이 범위에서 대체하므로 전역 패턴(상대 경로·legacy·프로젝트 추가분)을 합쳐 다시 선언한다
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          ...restrictedPatterns,
          ...groups.map(({ packages, message }) => ({
            group: anchorPackagePatterns(packages),
            message,
          })),
        ],
      },
    ],
    "local/no-restricted-dynamic-import": ["error", { groups }],
  };
}

/** 전역 `fetch`와 `globalThis`·`window`·`self`의 `.fetch` 우회 금지. */
function fetchRules(message) {
  return {
    "no-restricted-globals": ["error", { name: "fetch", message }],
    "no-restricted-properties": [
      "error",
      ...["globalThis", "window", "self"].map((object) => ({
        object,
        property: "fetch",
        message,
      })),
    ],
  };
}

/**
 * I/O 위치 제한 — HTTP 클라이언트·`fetch`는 `src/http/**`(hook·mapper 제외)·Route Handler·`src/proxy.ts`에서만,
 * DB 드라이버·ORM은 `src/db/**`와 `src/http/*\/{repository,factory}.ts`에서만 허용한다.
 * `src/domain/**`은 domain purity 블록이 같은 규칙을 선언하므로 제외하고, 블록끼리 범위가 겹치지 않게 나눈다
 * (겹치면 뒤 선언이 앞 선언을 통째로 덮어쓴다).
 */
export function buildIoLocationRestrictions(
  httpClientPackages,
  dbPackages,
  restrictedPatterns = baseRestrictedPatterns,
) {
  const db = { packages: dbPackages, message: DB_MESSAGE };
  return defineConfig([
    // page·UI·hooks·lib·i18n 등 src/http 밖: HTTP 클라이언트·fetch·DB 금지
    {
      files: ["src/**/*.{ts,tsx}"],
      ignores: [
        "src/http/**",
        "src/domain/**",
        "src/db/**",
        "src/app/**/route.ts",
        "src/proxy.ts",
        ...TEST_FILES,
      ],
      rules: {
        ...packageRules(restrictedPatterns, [
          { packages: httpClientPackages, message: OUTSIDE_HTTP_MESSAGE },
          db,
        ]),
        ...fetchRules(OUTSIDE_HTTP_MESSAGE),
      },
    },
    // hook·mapper: HTTP 클라이언트·fetch·DB 금지 (service는 factory로 받는다)
    {
      files: HOOK_MAPPER,
      rules: {
        ...packageRules(restrictedPatterns, [
          { packages: httpClientPackages, message: HOOK_MAPPER_MESSAGE },
          db,
        ]),
        ...fetchRules(HOOK_MAPPER_MESSAGE),
      },
    },
    // Route Handler·proxy·src/http 나머지(generated client 등): HTTP는 허용, DB만 금지
    {
      files: ["src/app/**/route.ts", "src/proxy.ts", "src/http/**/*.{ts,tsx}"],
      ignores: [...REPOSITORY_FACTORY, ...HOOK_MAPPER],
      rules: packageRules(restrictedPatterns, [db]),
    },
  ]);
}
