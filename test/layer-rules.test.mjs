// node --test test/*.test.mjs
// lint 규칙 데이터 회귀: React.FC 선택자 필드, src/app/** no-restricted-syntax 병합, NestJS 레이어별 패키지 금지.
// 저장소 루트에는 eslint가 없으므로 `eslint/config`의 defineConfig·globalIgnores를 stub으로 대신한다.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

const ESLINT_CONFIG_STUB =
  "data:text/javascript,export const defineConfig = (...blocks) => blocks.flat(Infinity); export const globalIgnores = (ignores) => ({ ignores });";
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "eslint/config") {
      return { url: ESLINT_CONFIG_STUB, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const { baseRestrictedSyntax } =
  await import("../rules/nextjs/base/eslint-rules/settings/restricted-syntax.mjs");
const { baseServerComponentRules } =
  await import("../rules/nextjs/base/eslint-rules/quality/server-component.mjs");
const { buildLayerRestrictions } =
  await import("../rules/nestjs/base/eslint-rules/builders/build-layer-restrictions.mjs");
const { baseFrameworkBannedPackages } =
  await import("../rules/nestjs/base/eslint-rules/settings/framework-banned-packages.mjs");
const { basePathAliasPattern } =
  await import("../rules/nestjs/base/eslint-rules/settings/path-alias-pattern.mjs");

/** 선택자 속성 `[field=/regex/]`의 regex를 꺼낸다. */
const attrRegex = (selector, field) => {
  const m = selector.match(
    new RegExp(`\\[${field.replace(".", "\\.")}=/(.+?)/\\]`),
  );
  return m && new RegExp(m[1]);
};

test("React.FC 선택자는 TSQualifiedName의 실제 필드(left/right)를 쓴다", () => {
  const selectors = baseRestrictedSyntax.map((s) => s.selector);
  // TSQualifiedName에는 object/property가 없다 — 이 형태는 절대 매칭되지 않는다
  for (const s of selectors) {
    assert.doesNotMatch(s, /typeName\.(object|property)/, s);
  }
  const qualified = selectors.find((s) => s.includes("TSQualifiedName"));
  assert.ok(qualified, "React.FC 선택자가 없다");
  assert.match(qualified, /\[left\.name='React'\]/);
  const right = attrRegex(qualified, "right.name");
  for (const name of ["FC", "FunctionComponent"]) assert.match(name, right);
  for (const name of ["FCX", "ReactNode", "VFC"])
    assert.doesNotMatch(name, right);
});

test("react에서 FC/FunctionComponent를 직접 import하는 형태도 잡는다", () => {
  const selector = baseRestrictedSyntax
    .map((s) => s.selector)
    .find((s) => s.includes("ImportSpecifier"));
  assert.ok(selector, "import 형태 선택자가 없다");
  assert.match(selector, /ImportDeclaration\[source\.value='react'\]/);
  const imported = attrRegex(selector, "imported.name");
  for (const name of ["FC", "FunctionComponent"]) assert.match(name, imported);
  assert.doesNotMatch("useState", imported);
});

test("src/app/** no-restricted-syntax는 전역 선택자와 Hook 금지를 함께 error로 담는다", () => {
  const block = baseServerComponentRules.find((b) =>
    b.files?.includes("src/app/**/*.{ts,tsx}"),
  );
  assert.ok(block, "src/app/** 블록이 없다");
  const [severity, ...entries] = block.rules["no-restricted-syntax"];
  assert.equal(severity, "error");
  const selectors = entries.map((e) => e.selector);
  for (const { selector } of baseRestrictedSyntax) {
    assert.ok(selectors.includes(selector), `전역 선택자 누락: ${selector}`);
  }
  assert.ok(selectors.includes("CallExpression[callee.name=/^use[A-Z]/]"));
  assert.ok(
    selectors.includes("CallExpression[callee.property.name=/^use[A-Z]/]"),
  );
});

const layerBlocks = buildLayerRestrictions(
  [...baseFrameworkBannedPackages, "@nestjs/typeorm", "mongoose"],
  ["@google-cloud/*"],
  basePathAliasPattern,
);
/** glob 레이어의 정적 import 금지 패턴 — 프레임워크(core 규칙)·외부 I/O(@typescript-eslint 규칙) 블록을 합친다. */
const IMPORT_RULES = [
  "no-restricted-imports",
  "@typescript-eslint/no-restricted-imports",
];
const patternsFor = (glob) => {
  const blocks = layerBlocks.filter((b) => b.files?.includes(glob));
  assert.ok(blocks.length > 0, `${glob} 블록이 없다`);
  return blocks.flatMap((b) =>
    IMPORT_RULES.flatMap((rule) => b.rules[rule]?.[1].patterns ?? []),
  );
};
/** glob 레이어의 외부 I/O 금지 블록 (infra 정적 import 규칙을 가진 블록). */
const ioBlockFor = (glob) =>
  layerBlocks.find(
    (b) =>
      b.files?.includes(glob) &&
      b.rules["@typescript-eslint/no-restricted-imports"],
  );
const bannedGroups = (patterns) =>
  patterns.filter((p) => p !== basePathAliasPattern).flatMap((p) => p.group);

test("service는 @nestjs/* 외 frameworkBannedPackages(프로젝트 추가분 포함)·infra SDK를 금지한다", () => {
  const patterns = patternsFor("src/modules/**/service/**/*.ts");
  const groups = bannedGroups(patterns);
  for (const pkg of [
    "typeorm",
    "typeorm/*",
    "express",
    "express/*",
    "class-validator",
    "class-transformer",
    "mongoose",
    "@google-cloud/*",
  ]) {
    assert.ok(groups.includes(pkg), `service 금지 누락: ${pkg}`);
  }
  // @nestjs/*는 Injectable/Inject/OnEvent 예외 로직이 담당 — 무조건 금지 group에 섞이면 예외가 깨진다
  const nestGroup = patterns.find((p) => p.group?.includes("@nestjs/*"));
  assert.deepEqual(nestGroup.group, [
    "@nestjs/*",
    "!@nestjs/common",
    "!@nestjs/event-emitter",
  ]);
  for (const p of patterns.filter((p) => p !== nestGroup)) {
    assert.ok(
      !p.group?.some((pkg) => pkg.startsWith("@nestjs/")),
      `@nestjs/*가 예외 없는 group에 섞였다: ${p.group}`,
    );
  }
  assert.ok(patterns.includes(basePathAliasPattern));
});

test("exception은 frameworkBannedPackages 전체 + infra SDK를 금지한다", () => {
  const groups = bannedGroups(patternsFor("src/modules/**/exception/**/*.ts"));
  for (const pkg of [
    ...baseFrameworkBannedPackages,
    "@nestjs/typeorm",
    "@google-cloud/*",
  ]) {
    assert.ok(groups.includes(pkg), `exception 금지 누락: ${pkg}`);
  }
});

test("module common/은 alias + typeorm·express·infra 금지 (@nestjs/*·class-validator 허용)", () => {
  const patterns = patternsFor("src/modules/**/common/**/*.ts");
  assert.ok(patterns.includes(basePathAliasPattern));
  const groups = bannedGroups(patterns);
  for (const pkg of [
    "typeorm",
    "typeorm/*",
    "express",
    "express/*",
    "@google-cloud/*",
  ]) {
    assert.ok(groups.includes(pkg), `module common 금지 누락: ${pkg}`);
  }
  for (const pkg of ["@nestjs/*", "class-validator", "class-transformer"]) {
    assert.ok(!groups.includes(pkg), `module common에서 허용돼야 함: ${pkg}`);
  }
});

test("common-pure lint 범위는 boundary element 패턴에서 파생된다", () => {
  assert.ok(patternsFor("src/common/constants/**/*.ts"));
});

test("레이어 간 import 금지는 boundaries 담당 — 경로 기반 레이어 group을 두지 않는다", () => {
  for (const block of layerBlocks) {
    const groups = bannedGroups(
      IMPORT_RULES.flatMap((rule) => block.rules[rule]?.[1].patterns ?? []),
    );
    assert.ok(
      !groups.some((g) => /^\*\*\/\w+\/\*\*$/.test(g)),
      `${block.files} 에 레이어 경로 group이 남아 있다: ${groups}`,
    );
  }
});

const { baseBoundaryRules: nextRules } =
  await import("../rules/nextjs/base/eslint-rules/boundaries/boundary-rules.mjs");
const { baseBoundaryIgnores: nextIgnores } =
  await import("../rules/nextjs/base/eslint-rules/boundaries/boundary-ignores.mjs");
const allowedFrom = (type) =>
  nextRules
    .filter((r) => [r.from.type].flat().includes(type))
    .flatMap((r) => [r.allow].flat())
    .flatMap((a) => [a.to.type].flat());

test("Next.js shared-type은 boundary 검사 대상이고 domain-*은 shared-type·lib-shared를 import하지 않는다", () => {
  assert.ok(!nextIgnores.includes("src/lib/types/**"));
  for (const type of [
    "domain-model",
    "domain-error",
    "domain-port",
    "domain-service",
  ]) {
    const allowed = allowedFrom(type);
    for (const shared of ["shared-type", "lib-shared", "lib-shared-barrel"]) {
      assert.ok(!allowed.includes(shared), `${type} → ${shared} 허용됨`);
    }
  }
});

test("Next.js http-barrel은 mapper·repository·factory만 import한다", () => {
  const importers = [
    ...new Set(
      nextRules
        .filter((r) =>
          [r.allow]
            .flat()
            .some((a) => [a.to.type].flat().includes("http-barrel")),
        )
        .flatMap((r) => [r.from.type].flat()),
    ),
  ].sort();
  assert.deepEqual(importers, [
    "http-factory",
    "http-mapper",
    "http-repository",
  ]);
  assert.deepEqual(allowedFrom("http-barrel").sort(), [
    "http-client",
    "http-dto",
    "http-endpoint",
    "http-service",
  ]);
});

const { baseBoundaryRules: nestRules } =
  await import("../rules/nestjs/base/eslint-rules/boundaries/boundary-rules.mjs");
const { baseRestrictedPatterns: nextRestrictedPatterns } =
  await import("../rules/nextjs/base/eslint-rules/settings/restricted-patterns.mjs");
/** from type → scope별 허용 to type 목록 (scope 없음은 "none"). */
const nestAllowed = (type, scope) =>
  nestRules
    .filter((r) => [r.from.type].flat().includes(type))
    .filter((r) => (r.scope ?? "none") === scope)
    .flatMap((r) => [r.allow].flat())
    .flatMap((a) => [a.to.type].flat());

test("NestJS provider는 같은 모듈 exception만 import한다 (다른 모듈 exception 불가)", () => {
  assert.ok(nestAllowed("provider", "module").includes("exception"));
  assert.ok(!nestAllowed("provider", "cross-module").includes("exception"));
});

test("NestJS common은 infrastructure-shared를 허용하고 infrastructure는 금지한다", () => {
  const allowed = nestAllowed("common", "none");
  assert.ok(allowed.includes("infrastructure-shared"));
  assert.ok(!allowed.includes("infrastructure"));
});

test("Next.js page·page-component는 domain-error를 허용하고 shared-ui는 금지한다", () => {
  assert.ok(allowedFrom("page").includes("domain-error"));
  assert.ok(allowedFrom("page-component").includes("domain-error"));
  assert.ok(!allowedFrom("shared-ui").includes("domain-error"));
  // page·page-component는 모듈 레이어가 아니므로 scope 없이 어느 feature의 errors든 허용
  for (const type of ["page", "page-component"]) {
    const rule = nextRules.find(
      (r) =>
        [r.from.type].flat().includes(type) &&
        [r.allow]
          .flat()
          .some((a) => [a.to.type].flat().includes("domain-error")),
    );
    assert.equal(rule.scope, undefined, `${type} 규칙에 scope가 있다`);
  }
});

test("Next.js 상대 경로 금지는 NestJS와 같은 `../**` 기준", () => {
  const relative = nextRestrictedPatterns.find((p) =>
    p.group.some((g) => g.startsWith("..")),
  );
  assert.deepEqual(relative.group, basePathAliasPattern.group);
  assert.doesNotMatch(relative.message, /deep/i);
});

// ─── 15~19: 외부 I/O 금지 목록 데이터 ───────────────────────────────────────
// 블록 조립·덮어쓰기(최종 적용 규칙)는 test/lint-fixtures.test.mjs가 실제 ESLint로 검사한다.
const { baseInfraBannedPackages } =
  await import("../rules/nestjs/base/eslint-rules/settings/infra-banned-packages.mjs");
const { baseDomainBannedPackages } =
  await import("../rules/nextjs/base/eslint-rules/settings/domain-banned-packages.mjs");
const { default: noRestrictedDynamicImport, matchesPackage } =
  await import("../rules/nestjs/base/custom-rules/no-restricted-dynamic-import.mjs");

test("동적 import 매칭은 패키지 경계 기준 접두어 (pkg·pkg/sub·@scope/*, 부정·유사 이름 제외)", () => {
  assert.ok(matchesPackage("axios", ["axios"]));
  assert.ok(matchesPackage("axios/lib/x", ["axios"]));
  assert.ok(matchesPackage("node:fs/promises", ["node:fs"]));
  assert.ok(matchesPackage("@aws-sdk/client-s3", ["@aws-sdk/*"]));
  assert.ok(matchesPackage("react-dom/client", ["react-dom/**"]));
  assert.ok(!matchesPackage("axios-retry", ["axios"]));
  assert.ok(!matchesPackage("@nestjs/common", ["!@nestjs/common"]));
  assert.ok(!matchesPackage("./http", ["http"]));
});

test("local/no-restricted-dynamic-import는 문자열 리터럴 import()만 보고한다", () => {
  const reports = [];
  const visitor = noRestrictedDynamicImport.create({
    options: [{ groups: [{ packages: ["typeorm"], message: "M" }] }],
    report: (r) => reports.push(r.message),
  });
  const call = (source) => visitor.ImportExpression({ source });
  call({ type: "Literal", value: "typeorm" });
  call({
    type: "TemplateLiteral",
    expressions: [],
    quasis: [{ value: { cooked: "typeorm/x" } }],
  });
  call({ type: "Literal", value: "lodash" });
  call({ type: "Identifier", name: "pkg" });
  assert.deepEqual(reports, [
    "'typeorm' dynamic import is restricted. M",
    "'typeorm/x' dynamic import is restricted. M",
  ]);
});

test("NestJS infra 기본 목록: HTTP·DB·메시징·SDK·Node I/O 포함, 순수 계산 내장은 제외", () => {
  for (const pkg of [
    "axios",
    "pg",
    "ioredis",
    "kafkajs",
    "@aws-sdk/*",
    "fs",
    "node:fs",
    "http",
    "node:child_process",
  ]) {
    assert.ok(baseInfraBannedPackages.includes(pkg), `누락: ${pkg}`);
  }
  for (const pkg of [
    "crypto",
    "node:crypto",
    "path",
    "util",
    "url",
    "events",
    "buffer",
  ]) {
    assert.ok(
      !baseInfraBannedPackages.includes(pkg),
      `순수 내장이 금지됨: ${pkg}`,
    );
  }
});

const { baseDbPackages } =
  await import("../rules/nextjs/base/eslint-rules/settings/db-packages.mjs");

test("Next.js domain 금지 목록은 DB 패키지 목록(baseDbPackages)을 그대로 포함한다", () => {
  for (const pkg of baseDbPackages) {
    assert.ok(baseDomainBannedPackages.includes(pkg), `domain 누락: ${pkg}`);
  }
});

// ─── factory 보조: basePath·전역 ignores 판정·ESLint 최소 버전 ───────────────
const { assertEslintVersion, assertProjectConfig, withBasePath } =
  await import("../rules/nextjs/lib/factory-helpers.mjs");

test("withBasePath: 모든 블록에 root를 붙이되 직접 쓴 basePath는 유지", () => {
  const blocks = withBasePath(
    [
      { rules: {} },
      { ignores: ["dist/**"] },
      { files: ["a"], basePath: "/p/x" },
    ],
    "/root",
  );
  assert.deepEqual(
    blocks.map((b) => b.basePath),
    ["/root", "/root", "/p/x"],
  );
});

test("assertProjectConfig: basePath가 붙은 ignores 전용 블록도 전역 ignores로 거부", () => {
  assert.throws(
    () => assertProjectConfig([{ ignores: ["x/**"], basePath: "/root" }], []),
    /global ignores/,
  );
  assert.doesNotThrow(() =>
    assertProjectConfig(
      [{ files: ["src/**"], ignores: ["x/**"], basePath: "/root", rules: {} }],
      [],
    ),
  );
});

test("assertEslintVersion: 9.30.0 미만이면 에러, 이상이면 통과", () => {
  const fake = (version) => () => ({ version });
  assert.throws(() => assertEslintVersion(fake("9.29.9")), /9\.30\.0/);
  assert.throws(() => assertEslintVersion(fake("8.57.0")), /9\.30\.0/);
  for (const v of ["9.30.0", "9.39.5", "10.0.0", "9.31.0-rc.1"]) {
    assert.doesNotThrow(() => assertEslintVersion(fake(v)), v);
  }
  // ESLint를 찾지 못하면 검사하지 않는다
  assert.doesNotThrow(() =>
    assertEslintVersion(() => {
      throw new Error("not found");
    }),
  );
});

test("NestJS strategy는 같은 모듈 strategy만 import한다 (하위 폴더 간 상속·조합)", () => {
  assert.ok(nestAllowed("strategy", "module").includes("strategy"));
  assert.ok(!nestAllowed("strategy", "cross-module").includes("strategy"));
  // service·provider → strategy 방향은 열지 않는다
  for (const from of ["service", "provider", "controller"])
    assert.ok(!nestAllowed(from, "module").includes("strategy"), from);
});

const IO_LAYER_GLOBS = [
  "src/modules/**/model/**/*.ts",
  "src/modules/**/service/**/*.ts",
  "src/modules/**/port/**/*.ts",
  "src/modules/**/exception/**/*.ts",
  "src/modules/**/dto/**/*.ts",
  "src/modules/**/common/**/*.ts",
  "src/modules/**/controller/**/*.ts",
  "src/common/constants/**/*.ts",
];

test("NestJS 외부 I/O 금지(정적·동적 import·fetch)는 *.spec.ts·*.test.ts를 제외한다", () => {
  for (const glob of IO_LAYER_GLOBS) {
    const block = ioBlockFor(glob);
    assert.ok(block, `${glob} I/O 블록이 없다`);
    assert.deepEqual(block.ignores, ["**/*.spec.ts", "**/*.test.ts"], glob);
    for (const rule of [
      "no-restricted-globals",
      "no-restricted-properties",
      "local/no-restricted-dynamic-import",
    ])
      assert.ok(block.rules[rule], `${glob}: ${rule}가 I/O 블록에 없다`);
    // 같은 규칙이 시험 파일을 빼지 않는 레이어 블록에 남아 있으면 제외가 무의미하다
    for (const other of layerBlocks.filter(
      (b) => b !== block && b.files?.includes(glob),
    ))
      assert.ok(
        !other.rules["local/no-restricted-dynamic-import"] &&
          !other.rules["no-restricted-globals"],
        `${glob}: I/O 규칙이 다른 블록에도 있다`,
      );
  }
});

test("NestJS 타입 전용 I/O import는 controller만 허용한다 (계약 레이어는 타입도 금지)", () => {
  for (const glob of IO_LAYER_GLOBS) {
    const [pattern] =
      ioBlockFor(glob).rules["@typescript-eslint/no-restricted-imports"][1]
        .patterns;
    assert.equal(
      pattern.allowTypeImports === true,
      glob === "src/modules/**/controller/**/*.ts",
      glob,
    );
  }
});
