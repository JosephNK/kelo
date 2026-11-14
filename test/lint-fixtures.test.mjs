// node --test test/*.test.mjs
// 실제 ESLint 실행 결과 검사: example 프로젝트에서 위반 fixture(lint-fixtures.data.mjs)를 lintText로 돌리고,
// example 전체 lint가 0건인지 확인한다.
//
// - 검사 대상 규칙을 최신으로: 시작 시 `rules/<fw>`의 패키지 포함 파일(npm pack --dry-run)과
//   example에 설치된 `eslint-config-kelo-<fw>`를 비교해 다르면 설치본에 복사(자동 동기화)한다.
// - example 의존성이 없으면(새 clone) 이유를 적고 skip한다.
// - 실제 lint는 lint-fixtures.runner.mjs가 프로젝트마다 별도 프로세스에서 실행한다. fixture는 가상 경로라
//   type-aware 파싱을 끄고 돈다.
// - 프로세스 cwd를 프로젝트 밖에 둔 실행(cross-cwd)에서도 경계·순환 검사가 살아 있는지 확인한다.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  crossCwdFixtures,
  dashCFixtures,
  nestjsFixtures,
  nextjsFixtures,
} from "./lint-fixtures.data.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** lint 0건을 검사할 example 프로젝트 (fixture는 단독 프로젝트 nextjs·nestjs에서 돈다). */
const PROJECTS = [
  { dir: "example/nextjs", fw: "nextjs", fixtures: nextjsFixtures },
  { dir: "example/nestjs", fw: "nestjs", fixtures: nestjsFixtures },
  { dir: "example/nx-monorepo/apps/admin", fw: "nextjs" },
  { dir: "example/nx-monorepo/apps/api", fw: "nestjs" },
];

const packFilesCache = new Map();
function packFiles(fw) {
  if (!packFilesCache.has(fw)) {
    const out = execFileSync(
      "npm",
      ["pack", "--dry-run", "--json", "--ignore-scripts"],
      { cwd: path.join(ROOT, "rules", fw), encoding: "utf8" },
    );
    packFilesCache.set(
      fw,
      JSON.parse(out)[0].files.map((f) => f.path),
    );
  }
  return packFilesCache.get(fw);
}

function walk(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory())
      return e.name === "node_modules" ? [] : walk(full, base);
    return [path.relative(base, full).split(path.sep).join("/")];
  });
}

/** 설치본을 rules/<fw> 패키지 내용과 같게 맞춘다. 바뀐 파일 목록을 돌려준다. */
function syncInstalledPackage(installed, fw) {
  const src = path.join(ROOT, "rules", fw);
  const files = packFiles(fw);
  const changed = [];
  for (const rel of files) {
    const from = path.join(src, rel);
    const to = path.join(installed, rel);
    const same =
      fs.existsSync(to) && fs.readFileSync(from).equals(fs.readFileSync(to));
    if (!same) {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(from, to);
      changed.push(rel);
    }
  }
  const keep = new Set(files);
  for (const rel of walk(installed)) {
    if (!keep.has(rel)) {
      fs.rmSync(path.join(installed, rel));
      changed.push(`-${rel}`);
    }
  }
  return changed;
}

/** example 프로젝트 준비: 의존성이 없으면 skip 사유, 있으면 설치본 동기화. */
function prepare({ dir, fw }) {
  const abs = path.join(ROOT, dir);
  const link = path.join(abs, "node_modules", `eslint-config-kelo-${fw}`);
  try {
    createRequire(path.join(abs, "package.json")).resolve("eslint");
  } catch {
    return {
      skip: `${dir} 의존성이 설치돼 있지 않음 (eslint 없음) — AGENTS.md의 "example 검증" 절에 따라 설치 후 다시 실행`,
    };
  }
  if (!fs.existsSync(link)) {
    return {
      skip: `${dir}/node_modules/eslint-config-kelo-${fw} 없음 — 로컬 pack을 풀어 넣은 뒤 다시 실행`,
    };
  }
  const changed = syncInstalledPackage(fs.realpathSync(link), fw);
  if (changed.length > 0) {
    console.log(
      `[lint-fixtures] ${dir}: eslint-config-kelo-${fw} 설치본을 rules/${fw}와 동기화 (${changed.length}개 파일)`,
    );
  }
  return {};
}

const prepared = new Map(PROJECTS.map((p) => [p.dir, prepare(p)]));
for (const [dir, ctx] of prepared) {
  // skip이 조용한 통과로 보이지 않게 stderr에도 남긴다
  if (ctx.skip) console.warn(`[lint-fixtures] SKIP ${dir}: ${ctx.skip}`);
}

/** 실행기를 띄워 결과를 받는다. `cwd`는 프로세스 cwd (기본: 프로젝트 디렉터리). */
function run(project, mode, cwd = path.join(ROOT, project.dir)) {
  const out = execFileSync(
    process.execPath,
    [
      path.join(ROOT, "test/lint-fixtures.runner.mjs"),
      project.fw,
      mode,
      path.join(ROOT, project.dir),
    ],
    { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  return JSON.parse(out);
}

/** 다른 cwd 검사에서 쓸 프로세스 cwd — 모노레포 앱은 모노레포 루트, 단독 프로젝트는 kelo 루트. */
const crossCwdOf = (dir) =>
  dir.startsWith("example/nx-monorepo/")
    ? path.join(ROOT, "example/nx-monorepo")
    : ROOT;

for (const project of PROJECTS) {
  const ctx = prepared.get(project.dir);
  const result = ctx.skip
    ? null
    : run(project, project.fixtures ? "project-fixtures" : "project");

  test(`${project.dir}: example 전체 lint 0건 (error·warning)`, (t) => {
    if (ctx.skip) return t.skip(ctx.skip);
    assert.deepEqual(result.lintProblems, []);
  });

  const checkFixtures = async (t, fixtures, results) => {
    for (const [i, fixture] of fixtures.entries()) {
      const actual = results[i];
      await t.test(fixture.name, () => {
        assert.deepEqual(
          actual.actual,
          [...fixture.expect].sort(),
          `${fixture.path}\n${actual.detail}`,
        );
      });
    }
  };

  if (project.fixtures) {
    test(`${project.dir}: 위반 fixture ${project.fixtures.length}건`, async (t) => {
      if (ctx.skip) return t.skip(ctx.skip);
      await checkFixtures(t, project.fixtures, result.fixtureResults);
    });
  }

  const crossFixtures = crossCwdFixtures[project.dir] ?? [];
  const crossCwd = crossCwdOf(project.dir);
  test(`${project.dir}: 프로세스 cwd가 ${path.relative(ROOT, crossCwd) || "kelo 루트"}여도 같은 결과 (${crossFixtures.length}건)`, async (t) => {
    if (ctx.skip) return t.skip(ctx.skip);
    const cross = run(project, "cross-cwd", crossCwd);
    await checkFixtures(t, crossFixtures, cross.fixtureResults);
  });

  const dashC = dashCFixtures[project.dir] ?? { lint: [], ignored: [] };
  test(`${project.dir}: eslint -c <프로젝트 설정>을 ${path.relative(ROOT, crossCwd) || "kelo 루트"}에서 실행해도 files 블록·전역 ignores 적용`, async (t) => {
    if (ctx.skip) return t.skip(ctx.skip);
    const res = run(project, "dash-c", crossCwd);
    await checkFixtures(t, dashC.lint, res.fixtureResults);
    await t.test("전역 ignores", () => {
      assert.deepEqual(
        res.ignoredResults.filter((r) => !r.ignored).map((r) => r.path),
        [],
      );
      assert.equal(res.ignoredResults.length, dashC.ignored.length);
    });
  });
}
