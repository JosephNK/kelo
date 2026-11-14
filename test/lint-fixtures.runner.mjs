// test/lint-fixtures.test.mjs가 띄우는 실행기 (프로젝트마다 별도 프로세스 — resolver·플러그인 캐시가 섞이지 않게).
// 사용: node lint-fixtures.runner.mjs <fw> <mode> <projectDir>  → stdout에 JSON 결과
//   mode "project": example 전체 lint + 위반 fixture (프로세스 cwd = 프로젝트)
//   mode "cross-cwd": 프로세스 cwd는 프로젝트 밖, ESLint 기준 디렉터리는 프로젝트 — 에디터가 모노레포
//                     루트를 cwd로 쓰는 경우. cross-cwd fixture만 검사한다.
//   mode "dash-c":    프로세스 cwd·ESLint cwd 모두 프로젝트 밖 + `overrideConfigFile`(= `eslint -c`)로
//                     프로젝트 설정 지정. dash-c fixture와 전역 ignores 판정을 검사한다.
import { createRequire } from "node:module";
import path from "node:path";

import {
  crossCwdFixtures,
  dashCFixtures,
  nestjsFixtures,
  nextjsFixtures,
  RELEVANT_RULE,
} from "./lint-fixtures.data.mjs";

const [fw, mode, projectDir] = process.argv.slice(2);
const root = path.resolve(projectDir);
const req = createRequire(path.join(root, "package.json"));
const { ESLint } = req("eslint");

/** 타입 정보가 필요한 typescript-eslint 규칙 (가상 경로 fixture에서는 끈다). */
function typeAwareRulesOff() {
  let plugin;
  try {
    plugin = req("@typescript-eslint/eslint-plugin");
  } catch {
    plugin = createRequire(req.resolve(`eslint-config-kelo-${fw}`))(
      "@typescript-eslint/eslint-plugin",
    );
  }
  return Object.fromEntries(
    Object.entries(plugin.rules)
      .filter(([, rule]) => rule.meta?.docs?.requiresTypeChecking)
      .map(([name]) => [`@typescript-eslint/${name}`, "off"]),
  );
}

/**
 * fixture용 ESLint. 가상 경로는 디스크에 없어 type-aware 파싱(projectService)을 끄고,
 * `virtual`이면 디스크 모듈 그래프를 전제로 하는 import/no-cycle(가상 파일에서 크래시)도 끈다.
 * 검사 대상 규칙(boundaries·no-restricted-*·local/*)은 둘 다 쓰지 않는다.
 */
function fixtureEslint(virtual, dashC = false) {
  return new ESLint({
    ...(dashC
      ? {
          cwd: process.cwd(),
          overrideConfigFile: path.join(root, "eslint.config.mjs"),
        }
      : { cwd: root }),
    overrideConfig: {
      languageOptions: {
        parserOptions: { projectService: false, project: false },
      },
      rules: {
        ...typeAwareRulesOff(),
        ...(virtual ? { "import/no-cycle": "off" } : {}),
      },
    },
  });
}

async function runFixtures(fixtures, dashC = false) {
  const virtualEslint = fixtureEslint(true, dashC);
  const realEslint = fixtureEslint(false, dashC);
  const out = [];
  for (const fixture of fixtures) {
    const eslint = fixture.realPath ? realEslint : virtualEslint;
    const [result] = await eslint.lintText(fixture.code, {
      filePath: path.join(root, fixture.path),
    });
    const relevant = result.messages.filter(
      (m) => m.fatal || RELEVANT_RULE.test(m.ruleId ?? ""),
    );
    out.push({
      name: fixture.name,
      actual: relevant
        .map((m) =>
          m.fatal
            ? `FATAL: ${m.message}`
            : `${m.ruleId}${m.severity === 1 ? "@warn" : ""}`,
        )
        .sort(),
      detail: relevant.map((m) => `  ${m.ruleId}: ${m.message}`).join("\n"),
    });
  }
  return out;
}

let lintProblems = [];
let fixtureResults = [];
let ignoredResults = [];
// crossCwdFixtures·dashCFixtures 키는 저장소 루트 기준 example 경로
const key = path
  .relative(path.resolve(import.meta.dirname, ".."), root)
  .split(path.sep)
  .join("/");
if (mode === "cross-cwd") {
  fixtureResults = await runFixtures(crossCwdFixtures[key] ?? []);
} else if (mode === "dash-c") {
  const { lint = [], ignored = [] } = dashCFixtures[key] ?? {};
  fixtureResults = await runFixtures(lint, true);
  const eslint = fixtureEslint(true, true);
  ignoredResults = await Promise.all(
    ignored.map(async (rel) => ({
      path: rel,
      ignored: await eslint.isPathIgnored(path.join(root, rel)),
    })),
  );
} else {
  const results = await new ESLint({ cwd: root }).lintFiles(["."]);
  lintProblems = results.flatMap((r) =>
    r.messages.map(
      (m) =>
        `${path.relative(root, r.filePath)}:${m.line} ${m.ruleId} ${m.message}`,
    ),
  );
  if (mode === "project-fixtures") {
    fixtureResults = await runFixtures(
      fw === "nextjs" ? nextjsFixtures : nestjsFixtures,
    );
  }
}

process.stdout.write(
  JSON.stringify({ lintProblems, fixtureResults, ignoredResults }),
);
