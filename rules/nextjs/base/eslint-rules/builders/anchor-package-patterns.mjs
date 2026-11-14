/**
 * 패키지 금지 목록을 no-restricted-imports group으로 쓸 때 맨 앞에 `/`를 붙여 루트에 고정한다.
 * gitignore 문법상 `/`가 없는 `http`는 `@/common/http/x`·`./http` 같은 경로 조각에도 걸리므로,
 * 패키지 이름(`http`, `axios`)은 `/http`로 바꿔 `http`와 `http/<sub>`만 막는다.
 * `/`가 이미 들어 있는 항목(`@aws-sdk/*`, `typeorm/*`)과 `!` 부정 항목은 그대로 둔다.
 *
 * rules/nestjs/base/eslint-rules/builders/anchor-package-patterns.mjs 와
 * rules/nextjs/base/eslint-rules/builders/anchor-package-patterns.mjs 는 동일 내용을 유지한다.
 */
export function anchorPackagePatterns(packages) {
  return packages.map((p) =>
    p.includes("/") || p.startsWith("!") ? p : `/${p}`,
  );
}
