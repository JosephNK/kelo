// Go 지원: 감지·kelo.yaml 검증, golangci-lint 설정 생성, git hook(실제 git commit으로 확인), example lint 0건.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import YAML from "yaml";

import { KELO, put, repo } from "./repo-helper.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GUARD = path.join(ROOT, "hooks/block-lint-config-edits.sh");
const GOMOD = "module example.com/a\n\ngo 1.26\n";
const CLEAN = "package a\n";
const UNUSED = "package a\n\nfunc unused() {}\n";
const UNFORMATTED = "package a\n\n// X is x.\nvar   X = 1\n";

// go가 없는 개발 PC에서만 건너뛴다 — CI에서는 반드시 실행한다
const hasGo = spawnSync("go", ["version"]).status === 0;
const needsGo = { skip: !hasGo && !process.env.CI && "go 없음" };

const SINGLE = { "kelo.yaml": "framework: go\nname: a\n", "go.mod": GOMOD };

const lint = (r, ...args) => {
  const res = spawnSync("sh", [".kelo/lint.sh", ...args], {
    cwd: r.dir,
    encoding: "utf8",
  });
  return { code: res.status, out: res.stdout + res.stderr };
};

describe("감지와 kelo.yaml", { concurrency: true }, () => {
  test("detect: go.mod를 찾고, vendor·testdata는 건너뛴다", () => {
    const single = JSON.parse(repo(SINGLE).kelo("detect").out);
    assert.equal(single.project.framework, "go");
    assert.equal(single.packageManager, "go");

    const multi = JSON.parse(
      repo({
        "services/api/go.mod": GOMOD,
        "worker/pyproject.toml": "[project]\n",
        "vendor/x/go.mod": GOMOD,
        "testdata/y/go.mod": GOMOD,
      }).kelo("detect").out,
    );
    assert.deepEqual(
      multi.workspaces.map((w) => [w.path, w.framework]),
      [
        ["services/api", "go"],
        ["worker", "python"],
      ],
    );
  });

  test("validate: Go만 있으면 packageManager는 go만 쓸 수 있다", () => {
    const validate = (pm) =>
      repo({
        ...SINGLE,
        "kelo.yaml": `framework: go\npackageManager: ${pm}\n`,
      }).kelo("validate");
    assert.equal(validate("go").code, 0);
    assert.match(validate("uv").err, /go 중 하나/);
  });
});

describe("생성물", { concurrency: true }, () => {
  test("setup: 문서·lint·hook을 만들고 go.mod와 프로젝트 설정은 보존한다", () => {
    const config = 'version: "2"\n';
    const r = repo({ ...SINGLE, ".golangci.yml": config });
    assert.match(r.setup(), /\.golangci\.yml도 이어서 실행합니다/);
    for (const f of [
      "AGENTS.md",
      "CLAUDE.md",
      "docs/ARCHITECTURE.md",
      "docs/CONVENTIONS.md",
      ".kelo/golangci.yml",
      ".kelo/lint.sh",
      ".githooks/pre-commit",
      ".githooks/commit-msg",
    ])
      assert.ok(r.exists(f), f);
    for (const f of ["package.json", ".husky", "go.sum"])
      assert.equal(r.exists(f), false, f);
    assert.equal(r.read("go.mod"), GOMOD);
    assert.equal(r.read(".golangci.yml"), config);
    assert.equal(r.git("config", "core.hooksPath").out, ".githooks");
    assert.doesNotMatch(r.read(".kelo/lint.sh"), /\{\{[A-Z_]+\}\}/);
  });

  test("setup: Python과 함께 쓰면 pre-commit 블록은 각각, commit-msg는 하나이고 재실행해도 같다", () => {
    const r = repo({
      "kelo.yaml":
        "workspaces:\n  - path: api\n    framework: go\n  - path: worker\n    framework: python\n",
      "api/go.mod": GOMOD,
      "worker/pyproject.toml": "[project]\n",
      // 2.9.x가 만든 commit-msg 블록은 새 블록으로 바뀐다
      ".githooks/commit-msg":
        "#!/bin/sh\n# kelo-python-start\nexit 1\n# kelo-python-end\necho mine\n",
    });
    r.setup();
    const hooks = () => [
      r.read(".githooks/pre-commit"),
      r.read(".githooks/commit-msg"),
    ];
    const [preCommit, commitMsg] = hooks();
    assert.match(preCommit, /for project in 'api';/);
    assert.match(preCommit, /for project in 'worker';/);
    assert.doesNotMatch(commitMsg, /kelo-python/);
    assert.equal(commitMsg.match(/kelo-commit-msg-start/g).length, 1);
    assert.match(commitMsg, /\necho mine\n$/);
    r.setup();
    assert.deepEqual(hooks(), [preCommit, commitMsg]);
  });

  test("lint 설정 보호 hook: .kelo는 막고 프로젝트 .golangci.yml은 허용한다", () => {
    const edit = (file) =>
      spawnSync("bash", [GUARD], {
        input: JSON.stringify({
          tool_name: "Edit",
          tool_input: { file_path: `/tmp/app/${file}` },
          cwd: "/tmp/app",
        }),
        encoding: "utf8",
        env: { ...process.env, KELO_ALLOW_LINT_CONFIG_EDIT: "" },
      }).status;
    assert.equal(edit(".kelo/golangci.yml"), 2);
    assert.equal(edit(".golangci.yml"), 0);
  });
});

test("ARCHITECTURE.md 트리에 layers.yaml의 어댑터가 모두 있다", () => {
  const read = (f) =>
    fs.readFileSync(path.join(ROOT, "rules/go/base", f), "utf8");
  const tree = read("lint-rules-structure-reference.md");
  const { adapters } = YAML.parse(read("layers.yaml"));
  for (const name of Object.entries(adapters).flat(2))
    assert.ok(new RegExp(`(^|[^a-z])${name}/`, "m").test(tree), name);
});

describe("lint 실행", { concurrency: true }, () => {
  test(
    "레이어 경계: 금지한 방향만 막고, 모듈 이름이 바뀌면 멈춘다",
    needsGo,
    () => {
      const m = "example.com/a/internal";
      // goimports 형식: 표준 라이브러리 묶음, 빈 줄, 나머지
      const go = (pkg, ...imports) => {
        const own = (i) => i.startsWith("example.com/");
        const groups = [imports.filter((i) => !own(i)), imports.filter(own)]
          .filter((g) => g.length)
          .map((g) => g.map((i) => `\t_ "${i}"\n`).join(""));
        return `package ${pkg}\n\nimport (\n${groups.join("\n")})\n`;
      };
      const r = repo({
        ...SINGLE,
        // 허용: 조립, 어댑터 → 도메인·통신 패키지, 같은 어댑터 안, 도메인 → 도메인, 이름만 비슷한 도메인
        "cmd/app/main.go": `${go("main", `${m}/handler`, `${m}/store`, "net/http")}\nfunc main() {}\n`,
        "internal/handler/h.go": go(
          "handler",
          `${m}/handler/dto`,
          `${m}/order`,
          "net/http",
        ),
        // 흔한 다른 이름도 어댑터이고, 같은 역할끼리는 import할 수 있다
        "internal/server/s.go": go("server", `${m}/handler`, "net/http"),
        "internal/repository/r.go": go("repository", "database/sql"),
        "internal/handler/dto/d.go": "package dto\n",
        "internal/store/p.go": go("store", `${m}/order`, "database/sql"),
        "internal/storefront/r.go": "package storefront\n",
        "internal/order/o.go": go("order", `${m}/storefront`),
      });
      r.setup();
      const ok = lint(r);
      assert.equal(ok.code, 0, ok.out);

      put(r.dir, {
        "internal/billing/a.go": go("billing", `${m}/store`),
        "internal/billing/c.go": go("billing", `${m}/repository`),
        "internal/api/a.go": go("api", `${m}/repository`),
        "internal/billing/b.go": go("billing", "database/sql/driver"),
        "internal/client/pay/c.go": go("pay", `${m}/handler/dto`),
      });
      const bad = lint(r);
      assert.notEqual(bad.code, 0);
      assert.match(bad.out, /billing\/a\.go.*도메인은 어댑터를/);
      assert.match(bad.out, /billing\/b\.go.*도메인은 통신·저장소/);
      assert.match(bad.out, /api\/a\.go.*역할이 다른 어댑터는/);
      assert.match(bad.out, /pay\/c\.go.*역할이 다른 어댑터는/);
      assert.match(bad.out, /\* depguard: 5/);

      put(r.dir, { "go.mod": GOMOD.replace("/a", "/b") });
      assert.match(lint(r).out, /모듈 이름이 바뀌었습니다/);
    },
  );

  test(
    "lint.sh: 위반·포맷을 잡고, 고치고, 프로젝트 설정도 이어서 실행한다",
    needsGo,
    () => {
      const r = repo(SINGLE);
      r.setup();
      assert.equal(lint(r).code, 0, "Go 파일이 없으면 통과");

      put(r.dir, { "a.go": UNFORMATTED });
      const bad = lint(r);
      assert.notEqual(bad.code, 0);
      assert.match(bad.out, /gofmt/);
      assert.equal(lint(r, "--fix").code, 0);
      assert.match(r.read("a.go"), /^var X = 1$/m);
      assert.equal(r.read("go.mod"), GOMOD);

      put(r.dir, {
        ".golangci.yml":
          'version: "2"\nlinters:\n  default: none\n  enable: [gochecknoglobals]\n',
      });
      const project = lint(r);
      assert.notEqual(project.code, 0);
      assert.match(project.out, /gochecknoglobals/);
    },
  );

  test(
    "doctor: 위반과 포맷을 나눠 세고, lint가 돌지 못하면 실패로 알린다",
    needsGo,
    () => {
      const r = repo({
        ...SINGLE,
        "a.go": `${UNFORMATTED}\nfunc unused() {}\n`,
      });
      r.setup();
      const doctor = () => JSON.parse(r.kelo("doctor", "--json").out)[0];
      const report = doctor();
      assert.equal(report.errors, 1);
      assert.equal(report.unformatted, 1);
      assert.deepEqual(report.topRules, [{ id: "unused", count: 1 }]);
      put(r.dir, { "go.mod": "broken\n" });
      assert.match(doctor().failed, /실행 실패/);
    },
  );

  test("pre-commit: 이번에 바꾼 파일의 위반만 막는다", needsGo, () => {
    const r = repo({
      "kelo.yaml": "workspaces:\n  - path: two words\n    framework: go\n",
      "two words/go.mod": GOMOD,
      "two words/old/old.go": "package old\n\nfunc legacy() {}\n",
    });
    r.git("add", "-A");
    assert.equal(r.git("commit", "-m", "chore: 시작").code, 0);
    r.setup();
    const pass = (message, files) => {
      const c = r.commit(message, files);
      assert.equal(c.code, 0, c.out + c.err);
    };
    pass("chore: 설정");
    // 같은 패키지의 기존 위반은 막지 않는다
    pass("feat: 추가", { "two words/old/new.go": "package old\n" });
    // 빌드 태그로 제외된 패키지·testdata·중첩 모듈·프로젝트 밖 파일은 대상이 아니다
    pass("feat: 대상 아님", {
      "two words/a.go": CLEAN,
      "two words/tagged/t.go": "//go:build plan9\n\npackage tagged\n",
      "two words/testdata/x.go": UNUSED,
      "two words/nested/go.mod": "module example.com/n\n\ngo 1.26\n",
      "two words/nested/n.go": UNUSED,
      "tools/x.go": UNUSED,
    });

    const bad = r.commit("feat: 위반", { "two words/b.go": UNUSED });
    assert.notEqual(bad.code, 0);
    assert.match(bad.out + bad.err, /b\.go:3:6.*\(unused\)/);
    assert.match(bad.err, /two words golangci-lint 검사 실패/);
    fs.rmSync(path.join(r.dir, "two words/b.go"));

    const broken = r.commit("feat: 문법", {
      "two words/c/c.go": "package c\nfunc {\n",
    });
    assert.notEqual(broken.code, 0);
    assert.match(broken.out + broken.err, /typecheck/);
  });
});

test("example/go: 생성물이 최신이고 lint·테스트를 통과한다", needsGo, () => {
  const run = (cmd, args, cwd = ROOT) =>
    spawnSync(cmd, args, { cwd, encoding: "utf8" });
  const status = () =>
    run("git", ["status", "--porcelain", "example/go"]).stdout;
  const before = status();
  const setup = run(process.execPath, [KELO, "setup", "-p", "example/go"]);
  assert.equal(setup.status, 0, setup.stderr);
  assert.doesNotMatch(setup.stdout, /Generated: .*(\.kelo|\.githooks)/);
  assert.doesNotMatch(setup.stdout, /Updated:/);
  assert.equal(status(), before);

  const [report] = JSON.parse(
    run(process.execPath, [KELO, "doctor", "-p", "example/go", "--json"])
      .stdout,
  );
  assert.equal(report.failed, undefined);
  assert.equal(report.errors, 0);
  assert.equal(report.unformatted, 0);

  const tests = run("go", ["test", "./..."], path.join(ROOT, "example/go"));
  assert.equal(tests.status, 0, tests.stdout + tests.stderr);
});
