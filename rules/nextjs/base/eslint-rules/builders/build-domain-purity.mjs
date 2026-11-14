import { defineConfig } from "eslint/config";

import { baseRestrictedPatterns } from "../settings/restricted-patterns.mjs";
import { anchorPackagePatterns } from "./anchor-package-patterns.mjs";

const PURE_MESSAGE =
  "Domain layer must be pure TypeScript — no frameworks, HTTP/DB clients or Node I/O modules. Use Repository ports for data access.";
const IO_GLOBAL_MESSAGE =
  "Domain layer must be pure. Use Repository ports for data access.";
const BROWSER_GLOBAL_MESSAGE = "Domain layer must not access browser globals.";

/**
 * 도메인 순수성 룰 생성기 (`src/domain/**`).
 * 프레임워크·I/O 패키지 import(동적 `import()` 포함) + 브라우저/I/O 글로벌 차단.
 * 데이터는 domain-port를 통해 repository에서 주입.
 * `no-restricted-imports`는 전역 패턴(restrictedPatterns)을 합쳐 다시 선언한다 — 이 범위에서 전역 선언을 대체하므로.
 */
export function buildDomainPurity(
  domainBannedPackages,
  restrictedPatterns = baseRestrictedPatterns,
) {
  return defineConfig([
    {
      files: ["src/domain/**/*.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              ...restrictedPatterns,
              {
                // 패키지 이름은 루트에 고정 — `http`가 `./http` 같은 경로 조각에 걸리지 않게
                group: anchorPackagePatterns(domainBannedPackages),
                message: PURE_MESSAGE,
              },
            ],
          },
        ],
        "local/no-restricted-dynamic-import": [
          "error",
          {
            groups: [{ packages: domainBannedPackages, message: PURE_MESSAGE }],
          },
        ],
        "no-restricted-globals": [
          "error",
          ...["fetch", "XMLHttpRequest", "WebSocket", "EventSource"].map(
            (name) => ({ name, message: IO_GLOBAL_MESSAGE }),
          ),
          ...[
            "window",
            "document",
            "navigator",
            "localStorage",
            "sessionStorage",
            "indexedDB",
          ].map((name) => ({ name, message: BROWSER_GLOBAL_MESSAGE })),
        ],
        // `globalThis.fetch`·`self.fetch` 우회 (`window`는 위 전역 금지로 이미 차단)
        "no-restricted-properties": [
          "error",
          ...["globalThis", "self"].map((object) => ({
            object,
            property: "fetch",
            message: IO_GLOBAL_MESSAGE,
          })),
        ],
      },
    },
  ]);
}
