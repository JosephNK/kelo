// Python 지원: 감지·kelo.yaml 검증, ruff 설정 생성, git hook(실제 git commit으로 확인), example lint 0건.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import commitlint from "../rules/common/commitlint.config.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KELO = path.join(ROOT, "scripts/kelo.mjs");
const GUARD = path.join(ROOT, "hooks/block-lint-config-edits.sh");
const PYPROJECT =
  '[project]\nname = "a"\nversion = "0"\nrequires-python = ">=3.13"\n';
const CLEAN = "x = 1\n";
const UNUSED_IMPORT = "import os\n";

// uv가 없는 개발 PC에서만 건너뛴다 — CI에서는 반드시 실행한다
const hasUv = spawnSync("uv", ["--version"]).status === 0;
const needsUv = { skip: !hasUv && !process.env.CI && "uv 없음" };

const tmpDirs = [];
after(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
});

function put(dir, files) {
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), content);
  }
}

// 사용자의 전역 git 설정(hooksPath 등)에 영향받지 않게 한다
const gitEnv = {
  ...process.env,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
};

function repo(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kelo-python-"));
  tmpDirs.push(dir);
  const git = (...args) => {
    const r = spawnSync("git", args, {
      cwd: dir,
      encoding: "utf8",
      env: gitEnv,
    });
    return { code: r.status, out: r.stdout.trim(), err: r.stderr };
  };
  git("init", "-q");
  git("config", "user.name", "t");
  git("config", "user.email", "t@example.invalid");
  put(dir, files);
  const kelo = (...args) => {
    const r = spawnSync(process.execPath, [KELO, ...args], {
      cwd: dir,
      encoding: "utf8",
      env: { ...gitEnv, PWD: dir },
    });
    return { code: r.status, out: r.stdout, err: r.stderr };
  };
  return {
    dir,
    git,
    kelo,
    setup() {
      const r = kelo("setup", "--no-install");
      assert.equal(r.code, 0, r.err);
      return r.out;
    },
    commit(message, changes = {}) {
      put(dir, changes);
      git("add", "-A");
      return git("commit", "--allow-empty", "-m", message);
    },
    read: (file) => fs.readFileSync(path.join(dir, file), "utf8"),
    exists: (file) => fs.existsSync(path.join(dir, file)),
  };
}

const SINGLE = {
  "kelo.yaml": "framework: python\nname: a\n",
  "pyproject.toml": PYPROJECT,
};
const TWO = {
  "kelo.yaml":
    "workspaces:\n  - path: one\n    framework: python\n  - path: two words\n    framework: python\n",
  "one/pyproject.toml": PYPROJECT,
  "two words/pyproject.toml": PYPROJECT,
};

describe("감지와 kelo.yaml", { concurrency: true }, () => {
  test("detect: 루트·하위 폴더의 pyproject.toml을 찾고 uv를 돌려준다", () => {
    const single = JSON.parse(repo(SINGLE).kelo("detect").out);
    assert.equal(single.mode, "single");
    assert.equal(single.project.framework, "python");
    assert.equal(single.packageManager, "uv");

    const multi = JSON.parse(
      repo({
        ...TWO,
        "apps/api/pyproject.toml": PYPROJECT,
        ".venv/x/pyproject.toml": PYPROJECT,
        "node_modules/y/pyproject.toml": PYPROJECT,
      }).kelo("detect").out,
    );
    assert.equal(multi.mode, "workspaces");
    assert.deepEqual(
      multi.workspaces.map((w) => w.path),
      ["apps/api", "one", "two words"],
    );
  });

  test("detect: Node 모노레포에서는 Python 폴더를 함께 보여주고 Node 패키지 매니저를 쓴다", () => {
    const d = JSON.parse(
      repo({
        "package.json": '{"workspaces":["apps/*"]}',
        "package-lock.json": "{}",
        "apps/api/nest-cli.json": "{}",
        "worker/pyproject.toml": PYPROJECT,
      }).kelo("detect").out,
    );
    assert.equal(d.packageManager, "npm");
    assert.deepEqual(
      d.workspaces.map((w) => [w.path, w.framework]),
      [
        ["apps/api", "nestjs"],
        ["worker", "python"],
      ],
    );
  });

  test("validate: Python만 있으면 uv만, Node가 있으면 uv를 쓸 수 없다", () => {
    const validate = (yaml) =>
      repo({ "kelo.yaml": yaml, "pyproject.toml": PYPROJECT }).kelo("validate");
    assert.equal(validate("framework: python\npackageManager: uv\n").code, 0);
    assert.match(
      validate("framework: python\npackageManager: npm\n").err,
      /uv 중 하나/,
    );
    assert.match(
      validate("framework: nestjs\npackageManager: uv\n").err,
      /npm \| yarn/,
    );
  });
});

describe("생성물", { concurrency: true }, () => {
  test("setup: Node 파일 없이 문서·ruff·hook을 만들고, 재실행해도 프로젝트 파일은 보존한다", () => {
    const r = repo(SINGLE);
    r.setup();
    for (const f of [
      "AGENTS.md",
      "CLAUDE.md",
      "docs/CONVENTIONS.md",
      ".kelo/ruff.toml",
      ".kelo/lint.sh",
      "ruff.toml",
      ".githooks/pre-commit",
      ".githooks/commit-msg",
    ])
      assert.ok(r.exists(f), f);
    for (const f of ["package.json", ".husky", "docs/ARCHITECTURE.md"])
      assert.equal(r.exists(f), false, f);
    assert.equal(r.read("pyproject.toml"), PYPROJECT);
    assert.equal(r.git("config", "core.hooksPath").out, ".githooks");

    const custom = 'extend = ".kelo/ruff.toml"\nline-length = 88\n';
    put(r.dir, { "ruff.toml": custom, "docs/FLOW.md": "mine\n" });
    const hook = r.read(".githooks/pre-commit");
    r.setup();
    assert.equal(r.read("ruff.toml"), custom);
    assert.equal(r.read("docs/FLOW.md"), "mine\n");
    assert.equal(r.read(".githooks/pre-commit"), hook);
  });

  test("setup: 기존 [tool.ruff]가 있으면 ruff.toml을 만들지 않고 안내한다", () => {
    const pyproject = `${PYPROJECT}\n[tool.ruff.lint]\nselect = ["F"]\n`;
    const r = repo({ ...SINGLE, "pyproject.toml": pyproject });
    assert.match(r.setup(), /기존 ruff 설정만 적용됩니다/);
    assert.equal(r.exists("ruff.toml"), false);
    assert.equal(r.read("pyproject.toml"), pyproject);
  });

  test("setup: 이미 쓰는 hook이 있으면 core.hooksPath를 바꾸지 않는다", () => {
    const custom = repo(SINGLE);
    custom.git("config", "core.hooksPath", "my-hooks");
    assert.match(custom.setup(), /이미 다른 hook 경로\(my-hooks\)/);
    assert.equal(custom.git("config", "core.hooksPath").out, "my-hooks");

    const legacy = repo({ ...SINGLE, ".git/hooks/pre-commit": "#!/bin/sh\n" });
    assert.match(legacy.setup(), /기존 hook\(pre-commit\)/);
    assert.equal(legacy.git("config", "core.hooksPath").out, "");
  });

  test("setup: graphify도 .githooks에 붙고, 해제하면 Python 검사는 남는다", () => {
    const r = repo(SINGLE);
    const yaml = SINGLE["kelo.yaml"];
    put(r.dir, { "kelo.yaml": `${yaml}graphify: true\n` });
    r.setup();
    assert.match(r.read(".githooks/pre-push"), /^#!\/bin\/sh\n# kelo-graphify/);
    assert.equal(r.exists(".husky"), false);
    put(r.dir, { "kelo.yaml": `${yaml}graphify: false\n` });
    r.setup();
    assert.equal(r.exists(".githooks/pre-push"), false);
    assert.ok(r.exists(".githooks/pre-commit"));
  });

  test("setup: husky 저장소에서는 .husky/pre-commit에 추가하고 기존 내용을 보존한다", () => {
    const r = repo({ ...TWO, ".husky/pre-commit": "npm run check\n" });
    r.setup();
    assert.match(
      r.read(".husky/pre-commit"),
      /^# kelo-python-start[\s\S]*'one' 'two words'[\s\S]*# kelo-python-end\nnpm run check\n$/,
    );
    assert.equal(r.exists(".githooks"), false);
    assert.equal(r.git("config", "core.hooksPath").out, "");
  });

  test("lint 설정 보호 hook: .kelo는 막고 프로젝트 ruff.toml은 허용한다", () => {
    const guard = (tool_name, tool_input) =>
      spawnSync("bash", [GUARD], {
        input: JSON.stringify({ tool_name, tool_input, cwd: "/tmp/app" }),
        encoding: "utf8",
        env: { ...process.env, KELO_ALLOW_LINT_CONFIG_EDIT: "" },
      }).status;
    const edit = (file) => guard("Edit", { file_path: `/tmp/app/${file}` });
    assert.equal(edit(".kelo/ruff.toml"), 2);
    assert.equal(edit(".kelo/lint.sh"), 2);
    assert.equal(edit("ruff.toml"), 0);
    assert.equal(guard("Bash", { command: "rm .kelo/ruff.toml" }), 2);
    assert.equal(guard("Bash", { command: "sh .kelo/lint.sh --fix" }), 0);
  });
});

describe("git commit", { concurrency: true }, () => {
  test("commit-msg: Conventional Commits만 통과한다", () => {
    const r = repo(SINGLE);
    r.setup();
    const ok = [
      ...commitlint.rules["type-enum"][2].map((t) => `${t}: 변경`),
      "feat(api): 로그인 추가",
      "feat!: 응답 형식 변경",
      `feat: ${"가".repeat(94)}`, // 100자
      "Merge branch 'a'",
      'Revert "feat: a"',
      "fixup! feat: a",
      "feat: 제목\n\n- 본문은 Uppercase. 마침표도 된다.",
    ];
    const bad = [
      "로그인 추가",
      "update: 로그인 추가",
      "feat:로그인 추가",
      "feat: Add login",
      "feat: 로그인 추가.",
      `feat: ${"가".repeat(95)}`,
    ];
    for (const m of ok) assert.equal(r.commit(m).code, 0, m);
    for (const m of bad) {
      const c = r.commit(m);
      assert.notEqual(c.code, 0, m);
      assert.match(c.err, /커밋 메시지 형식 오류/, m);
    }
  });

  test("pre-commit: 위반이 있는 staged Python 파일만 막는다", needsUv, () => {
    const r = repo(TWO);
    r.setup();
    assert.equal(r.commit("chore: 설정").code, 0);
    assert.equal(r.commit("feat: 추가", { "one/a b.py": CLEAN }).code, 0);

    const bad = r.commit("feat: 추가", { "two words/b.py": UNUSED_IMPORT });
    assert.notEqual(bad.code, 0);
    assert.match(bad.out + bad.err, /F401/);
    assert.match(bad.err, /two words ruff 검사 실패/);

    // unstaged 위반은 막지 않는다
    r.git("reset", "-q");
    r.git("add", "one");
    assert.equal(r.git("commit", "--allow-empty", "-m", "docs: 메모").code, 0);
    // 프로젝트 밖 Python 파일은 대상이 아니다
    fs.rmSync(path.join(r.dir, "two words/b.py"));
    assert.equal(
      r.commit("feat: 도구", { "tools/x.py": "import os\n" }).code,
      0,
    );
    // 포맷 위반
    assert.notEqual(r.commit("feat: 포맷", { "one/c.py": "x=1\n" }).code, 0);
  });
});

test("example/python: 생성물이 최신이고 lint 0건", needsUv, () => {
  const before = spawnSync("git", ["status", "--porcelain", "example/python"], {
    cwd: ROOT,
    encoding: "utf8",
  }).stdout;
  const setup = spawnSync(
    process.execPath,
    [KELO, "setup", "-p", "example/python"],
    { cwd: ROOT, encoding: "utf8" },
  );
  assert.equal(setup.status, 0, setup.stderr);
  assert.doesNotMatch(setup.stdout, /Generated: .*(\.kelo|\.githooks|ruff)/);
  assert.doesNotMatch(setup.stdout, /Updated:/);
  const after = spawnSync("git", ["status", "--porcelain", "example/python"], {
    cwd: ROOT,
    encoding: "utf8",
  }).stdout;
  assert.equal(after, before);

  const doctor = spawnSync(
    process.execPath,
    [KELO, "doctor", "-p", "example/python", "--json"],
    { cwd: ROOT, encoding: "utf8" },
  );
  const [report] = JSON.parse(doctor.stdout);
  assert.equal(report.failed, undefined);
  assert.equal(report.errors, 0);
  assert.equal(report.unformatted, 0);
});
