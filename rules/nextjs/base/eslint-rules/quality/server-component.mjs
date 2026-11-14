import { defineConfig } from "eslint/config";

import { baseRestrictedSyntax } from "../settings/restricted-syntax.mjs";

const HOOK_CALL_MESSAGE =
  "Page/layout files are Server Components and must not call Hooks. Move Hook calls to _components/.";

/**
 * Server Component(`src/app/**`, `_components/`·`_providers/` 제외)에서 React Hook 호출 금지 — 런타임 에러 차단.
 * 같은 `no-restricted-syntax`를 다시 선언하면 전역 선택자가 덮어써지므로 `baseRestrictedSyntax`를 함께 담아 이 범위에서는 error로 적용한다.
 */
export const baseServerComponentRules = defineConfig([
  {
    files: ["src/app/**/*.{ts,tsx}"],
    ignores: ["src/app/**/_components/**", "src/app/**/_providers/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...baseRestrictedSyntax,
        {
          selector: "CallExpression[callee.name=/^use[A-Z]/]",
          message: HOOK_CALL_MESSAGE,
        },
        {
          selector: "CallExpression[callee.property.name=/^use[A-Z]/]",
          message: HOOK_CALL_MESSAGE,
        },
      ],
    },
  },
]);
