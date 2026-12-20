// node --test test/*.test.mjs
// 구조 검사 커스텀 규칙이 절대 경로의 첫 `/src/`가 아니라 프로젝트 루트 기준으로 판정하는지.
// 프로젝트 상위 경로에 `src`·`src/modules`·`src/domain`이 있는 임시 디렉터리에서 규칙을 가짜 context로 직접 실행한다.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";

import enforceFileSuffix from "../rules/nestjs/base/custom-rules/enforce-file-suffix.mjs";
import noEntityReturn from "../rules/nestjs/base/custom-rules/no-entity-return.mjs";
import noNestedLayerDir from "../rules/nestjs/base/custom-rules/no-nested-layer-dir.mjs";
import noUnknownDomainFolder from "../rules/nestjs/base/custom-rules/no-unknown-domain-folder.mjs";
import noNestedFeatureDir from "../rules/nextjs/base/custom-rules/no-nested-feature-dir.mjs";
import noUnknownSrcDir from "../rules/nextjs/base/custom-rules/no-unknown-src-dir.mjs";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "kelo-root-"));
after(() => fs.rmSync(TMP, { recursive: true, force: true }));

/** 디렉터리·파일 생성 (파일은 빈 내용). 경로는 TMP 기준. */
function mk(...files) {
  for (const rel of files) {
    const abs = path.join(TMP, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, "");
  }
}

/**
 * 규칙을 실행해 보고된 messageId 목록을 돌려준다.
 * `root`는 factory가 settings `boundaries/root-path`로 넘기는 프로젝트 루트.
 */
function run(rule, root, file) {
  const reports = [];
  const filename = path.join(TMP, file);
  const context = {
    filename,
    physicalFilename: filename,
    cwd: "/",
    settings: { "boundaries/root-path": path.join(TMP, root) },
    options: [],
    report: (r) => reports.push(r.messageId),
  };
  const visitors = rule.create(context);
  visitors.Program?.({ type: "Program" });
  return { reports, visitors };
}

// 상위에 src가 있는 프로젝트들 (각 테스트가 서로 다른 루트를 쓴다 — 규칙의 모듈 레벨 중복 보고 캐시 회피)
mk(
  // nextjs: 상위 TMP/n1/src 아래 다른 폴더가 있다
  "n1/src/other-project/x.ts",
  "n1/src/app1/src/components/button.tsx",
  // nextjs: 상위 경로가 src/domain/<app> — 옛 판정은 <app>을 feature로 보고 그 안의 src/를 중첩 폴더로 오판
  "n2/src/domain/app2/src/domain/user/model.ts",
  // nestjs: 상위 경로가 src/modules/<app>
  "s1/src/modules/app3/src/modules/order/service/order.service.ts",
  "s2/src/modules/app4/scripts/service/sub/run.ts",
  "s3/src/modules/app5/scripts/service/run.ts",
  "s4/src/modules/app6/scripts/service/run.service.ts",
  // 정상 위치의 기존 동작
  "ok1/src/unknown-dir/x.ts",
  "ok1/src/components/a.tsx",
  "ok2/src/domain/user/sub/model.ts",
  "ok3/src/modules/order/weird/x.ts",
  "ok3/src/modules/order/service/order.service.ts",
  "ok4/src/modules/order/service/sub/x.ts",
  "ok5/src/modules/order/service/helper.ts",
  // 루트 밖 파일
  "out1/src/foo/y.ts",
  "out1/src/bar/z.ts",
);

test("no-unknown-src-dir: 상위 경로의 src를 프로젝트 src로 보지 않는다", () => {
  assert.deepEqual(
    run(noUnknownSrcDir, "n1/src/app1", "n1/src/app1/src/components/button.tsx")
      .reports,
    [],
  );
  assert.deepEqual(
    run(noUnknownSrcDir, "ok1", "ok1/src/components/a.tsx").reports,
    ["unknownDir"],
  );
});

test("no-nested-feature-dir: 상위 경로의 src/domain/<x>를 feature로 보지 않는다", () => {
  assert.deepEqual(
    run(
      noNestedFeatureDir,
      "n2/src/domain/app2",
      "n2/src/domain/app2/src/domain/user/model.ts",
    ).reports,
    [],
  );
  assert.deepEqual(
    run(noNestedFeatureDir, "ok2", "ok2/src/domain/user/sub/model.ts").reports,
    ["nestedDir"],
  );
});

test("no-unknown-domain-folder: 상위 경로의 src/modules를 기준으로 삼지 않는다", () => {
  assert.deepEqual(
    run(
      noUnknownDomainFolder,
      "s1/src/modules/app3",
      "s1/src/modules/app3/src/modules/order/service/order.service.ts",
    ).reports,
    [],
  );
  assert.deepEqual(
    run(
      noUnknownDomainFolder,
      "ok3",
      "ok3/src/modules/order/service/order.service.ts",
    ).reports,
    ["unknownFolder"],
  );
});

test("no-nested-layer-dir: 프로젝트 src/modules 밖 파일은 보지 않는다", () => {
  assert.deepEqual(
    run(
      noNestedLayerDir,
      "s2/src/modules/app4",
      "s2/src/modules/app4/scripts/service/sub/run.ts",
    ).reports,
    [],
  );
  assert.deepEqual(
    run(noNestedLayerDir, "ok4", "ok4/src/modules/order/service/sub/x.ts")
      .reports,
    ["nestedDir"],
  );
});

test("enforce-file-suffix: 프로젝트 src/modules 밖 파일은 보지 않는다", () => {
  assert.deepEqual(
    run(
      enforceFileSuffix,
      "s3/src/modules/app5",
      "s3/src/modules/app5/scripts/service/run.ts",
    ).reports,
    [],
  );
  assert.deepEqual(
    run(enforceFileSuffix, "ok5", "ok5/src/modules/order/service/helper.ts")
      .reports,
    ["wrongSuffix"],
  );
});

test("no-entity-return: 프로젝트 src/modules 밖 파일에는 검사기를 걸지 않는다", () => {
  const outside = run(
    noEntityReturn,
    "s4/src/modules/app6",
    "s4/src/modules/app6/scripts/service/run.service.ts",
  );
  assert.deepEqual(Object.keys(outside.visitors), []);
  const inside = run(
    noEntityReturn,
    "ok3",
    "ok3/src/modules/order/service/order.service.ts",
  );
  assert.ok(Object.keys(inside.visitors).length > 0);
});

test("루트 밖 파일은 구조 규칙 대상이 아니다", () => {
  assert.deepEqual(
    run(noUnknownSrcDir, "ok1", "out1/src/foo/y.ts").reports,
    [],
  );
});

test("no-nested-layer-dir: strategy/만 하위 폴더 한 단계 허용, 그 외·더 깊은 경로는 거절", () => {
  const nested = (file) => run(noNestedLayerDir, "ok6", `ok6/${file}`).reports;
  // 허용
  for (const file of [
    "src/modules/scrape/strategy/ndmarket/product-popularity.api-scraper.strategy.ts",
    "src/modules/scrape/strategy/token-login.strategy.ts",
    "src/modules/crawl/scrape/strategy/auth-schemes/token-login-authenticator.strategy.ts",
    "src/modules/scrape/service/scrape.service.ts",
    "src/modules/scrape/strategy/ndmarket/a/b.spec.ts",
  ])
    assert.deepEqual(nested(file), [], file);
  // strategy 두 단계 이상
  for (const file of [
    "src/modules/scrape/strategy/ndmarket/api/x.strategy.ts",
    "src/modules/scrape/strategy/a/b/c/x.strategy.ts",
    "src/modules/crawl/scrape/strategy/a/b/x.strategy.ts",
  ])
    assert.deepEqual(nested(file), ["tooDeep"], file);
  // 다른 레이어 한 단계·두 단계 이상
  for (const file of [
    "src/modules/order/service/sub/x.service.ts",
    "src/modules/order/service/a/b/x.service.ts",
    "src/modules/order/dto/request/v1/x.request.dto.ts",
    "src/modules/commerce/cart/model/a/b/x.entity.ts",
    "src/modules/order/common/a/b/x.ts",
  ])
    assert.deepEqual(nested(file), ["nestedDir"], file);
});

test("enforce-file-suffix: 레이어 아래 깊이와 무관하게 검사한다", () => {
  const suffix = (file) => run(enforceFileSuffix, "ok7", `ok7/${file}`).reports;
  for (const file of [
    "src/modules/scrape/strategy/ndmarket/ndmarket.api-authenticator.strategy.ts",
    "src/modules/scrape/strategy/ndmarket/index.ts",
    "src/modules/order/model/a/b/anything.ts",
  ])
    assert.deepEqual(suffix(file), [], file);
  for (const file of [
    "src/modules/scrape/strategy/ndmarket/helper.ts",
    "src/modules/scrape/strategy/a/b/helper.ts",
    "src/modules/order/service/a/b/helper.ts",
    "src/modules/commerce/cart/provider/sub/cart.ts",
  ])
    assert.deepEqual(suffix(file), ["wrongSuffix"], file);
});
