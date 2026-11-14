// =============================================================================
// local/no-restricted-dynamic-import
// -----------------------------------------------------------------------------
// `no-restricted-imports`는 정적 import만 검사한다. 금지 패키지를 `await import("axios")`
// 처럼 동적으로 불러오는 우회를 막는다 — 문자열 리터럴(또는 식 없는 template literal)
// 인자만 대상. 별도 규칙이라 같은 파일 범위의 `no-restricted-syntax` 선언과 서로 덮어쓰지 않는다.
//
// 패키지 표기는 no-restricted-imports group과 같다: `pkg`, `pkg/*`, `pkg/**`, `@scope/*`.
// 패키지 경계 기준 접두어 매칭이라 `pkg`는 `pkg`와 `pkg/<sub>`를 모두 막고, `!` 부정 항목은 무시한다.
//
// rules/nestjs/base/custom-rules/no-restricted-dynamic-import.mjs 와
// rules/nextjs/base/custom-rules/no-restricted-dynamic-import.mjs 는 동일 내용을 유지한다.
// =============================================================================

/** `pkg` / `pkg/*` / `pkg/**` / `@scope/*` → 패키지 경계 접두어 (`pkg`, `@scope`). */
function toPrefix(pattern) {
  return pattern.replace(/\/\*\*?$/, "").replace(/^\//, "");
}

export function matchesPackage(source, patterns) {
  return patterns
    .filter((p) => typeof p === "string" && !p.startsWith("!"))
    .map(toPrefix)
    .some((prefix) => source === prefix || source.startsWith(`${prefix}/`));
}

function staticSource(node) {
  if (node.type === "Literal" && typeof node.value === "string") {
    return node.value;
  }
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis[0].value.cooked;
  }
  return null;
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description:
        "금지 패키지를 동적 import()로 불러오는 것을 막는다 (no-restricted-imports 보완)",
    },
    schema: [
      {
        type: "object",
        properties: {
          groups: {
            type: "array",
            items: {
              type: "object",
              properties: {
                packages: { type: "array", items: { type: "string" } },
                message: { type: "string" },
              },
              required: ["packages", "message"],
              additionalProperties: false,
            },
          },
        },
        required: ["groups"],
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const { groups } = context.options[0] ?? { groups: [] };
    return {
      ImportExpression(node) {
        const source = staticSource(node.source);
        if (source === null) return;
        const group = groups.find((g) => matchesPackage(source, g.packages));
        if (group) {
          context.report({
            node,
            message: `'${source}' dynamic import is restricted. ${group.message}`,
          });
        }
      },
    };
  },
};
