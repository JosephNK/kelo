// graphify 연동: gen-graphify.mjs 동작, kelo.yaml `graphify` 검증·적용, 생성된 pre-push의 실제 git push 동작.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GEN = path.join(ROOT, "scripts/gen-graphify.mjs");
const KELO = path.join(ROOT, "scripts/kelo.mjs");
const HOOK = ".husky/pre-push";
const RULE = ".claude/rules/kelo-graphify.md";

const tmpDirs = [];
after(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
});

function tmp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kelo-graphify-"));
  tmpDirs.push(dir);
  return dir;
}

function put(dir, files) {
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), content);
  }
}

function project(files = {}) {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, ".git"));
  put(dir, files);
  return dir;
}

function run(script, args, cwd) {
  const res = spawnSync(process.execPath, [script, ...args], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, PWD: cwd },
  });
  return { code: res.status, out: res.stdout, err: res.stderr };
}

const gen = (dir, ...args) => run(GEN, ["-p", ".", ...args], dir);
const read = (dir, file) => fs.readFileSync(path.join(dir, file), "utf8");
const exists = (dir, file) => fs.existsSync(path.join(dir, file));
const count = (text, part) => text.split(part).length - 1;

// ─── gen-graphify.mjs ───────────────────────────────────────────────────────

test("gen: 4개 파일을 만들고 재실행해도 그대로다", () => {
  const dir = project();
  const files = [HOOK, RULE, ".gitignore", ".graphifyignore"];
  assert.equal(gen(dir).code, 0);
  const first = files.map((f) => read(dir, f));
  assert.equal(gen(dir).code, 0);
  assert.deepEqual(
    files.map((f) => read(dir, f)),
    first,
  );
  assert.match(first[1], /graphify query/);
  assert.match(first[1], /\/graphify --update/);
  assert.match(first[2], /^graphify-out\/$/m);
  assert.match(first[3], /^\*\.png$/m);
});

test("gen: 기존 pre-push·ignore 내용을 보존하고 블록은 맨 앞(shebang 뒤)에 둔다", () => {
  const own = '#!/bin/sh\nnpm run check\nexec git lfs pre-push "$@"\n';
  const dir = project({ [HOOK]: own, ".gitignore": "node_modules" });
  assert.equal(gen(dir).code, 0);
  const hook = read(dir, HOOK);
  assert.ok(hook.startsWith("#!/bin/sh\n# kelo-graphify-start"));
  assert.ok(hook.endsWith('npm run check\nexec git lfs pre-push "$@"\n'));
  assert.match(read(dir, ".gitignore"), /^node_modules$/m);

  assert.equal(gen(dir, "--remove").code, 0);
  assert.equal(read(dir, HOOK), own);
});

test("gen: 이미 graphify-out을 무시하면 .gitignore를 건드리지 않는다", () => {
  const dir = project({ ".gitignore": "/graphify-out\n" });
  assert.equal(gen(dir).code, 0);
  assert.equal(read(dir, ".gitignore"), "/graphify-out\n");
});

test("gen: 이전 버전 블록은 새 블록으로 교체한다", () => {
  const dir = project({
    [HOOK]: "# kelo-graphify-start\nold\n# kelo-graphify-end\nnpm test\n",
  });
  assert.equal(gen(dir).code, 0);
  const hook = read(dir, HOOK);
  assert.doesNotMatch(hook, /^old$/m);
  assert.equal(count(hook, "# kelo-graphify-start"), 1);
  assert.ok(hook.endsWith("# kelo-graphify-end\nnpm test\n"));
});

test("gen: --remove는 hook·규칙만 지우고 ignore와 그래프는 남긴다", () => {
  const dir = project({ "graphify-out/graph.json": "{}" });
  assert.equal(gen(dir).code, 0);
  assert.equal(gen(dir, "--remove").code, 0);
  assert.equal(exists(dir, HOOK), false);
  assert.equal(exists(dir, ".claude/rules"), false);
  assert.match(read(dir, ".gitignore"), /^graphify-out\/$/m);
  assert.ok(exists(dir, "graphify-out/graph.json"));
  assert.equal(gen(dir, "--remove").code, 0);
});

test("gen: 손상된 블록이면 아무것도 쓰지 않고 실패한다", () => {
  const broken = "# kelo-graphify-start\nnpm test\n";
  const dir = project({ [HOOK]: broken });
  assert.notEqual(gen(dir).code, 0);
  assert.equal(read(dir, HOOK), broken);
  assert.equal(exists(dir, RULE), false);
  assert.equal(exists(dir, ".gitignore"), false);
});

// ─── kelo.yaml ──────────────────────────────────────────────────────────────

const SINGLE = "framework: nestjs\nname: a\nagents: false\n";
const MONO = (extra, wsExtra = "") =>
  `packageManager: npm\n${extra}workspaces:\n  - path: apps/api\n    framework: nestjs\n    agents: false\n${wsExtra}`;

test("validate: true/false만 허용하고 워크스페이스 항목에는 둘 수 없다", () => {
  const validate = (yaml) =>
    run(
      KELO,
      ["validate"],
      project({ "kelo.yaml": yaml, "apps/api/package.json": "{}" }),
    );
  assert.equal(validate(`${SINGLE}graphify: true\n`).code, 0);
  assert.equal(validate(`${SINGLE}graphify: false\n`).code, 0);
  assert.equal(validate(MONO("graphify: true\n")).code, 0);
  assert.match(validate(`${SINGLE}graphify: "yes"\n`).err, /graphify는 true/);
  assert.match(
    validate(MONO("", "    graphify: true\n")).err,
    /알 수 없는 키 graphify/,
  );
});

test("setup --no-install(단일): 적용 → false로 해제, 키가 없으면 단계도 없다", () => {
  const dir = project({
    "kelo.yaml": SINGLE,
    "package.json": "{}",
    "tsconfig.json": "{}",
  });
  const setup = () => run(KELO, ["setup", "--no-install"], dir);

  let r = setup();
  assert.equal(r.code, 0, r.err);
  assert.doesNotMatch(r.out, /gen-graphify/);

  put(dir, { "kelo.yaml": `${SINGLE}graphify: true\n` });
  r = setup();
  assert.equal(r.code, 0, r.err);
  assert.ok(exists(dir, HOOK) && exists(dir, RULE));
  assert.ok(exists(dir, ".husky/pre-commit"));

  put(dir, { "kelo.yaml": `${SINGLE}graphify: false\n` });
  r = setup();
  assert.equal(r.code, 0, r.err);
  assert.equal(exists(dir, HOOK) || exists(dir, RULE), false);
});

test("setup --no-install(모노레포): 루트에만 적용한다", () => {
  const dir = project({
    "kelo.yaml": MONO("graphify: true\n"),
    "package.json": "{}",
    "apps/api/package.json": "{}",
    "apps/api/tsconfig.json": "{}",
  });
  const r = run(KELO, ["setup", "--no-install"], dir);
  assert.equal(r.code, 0, r.err);
  assert.ok(exists(dir, HOOK) && exists(dir, RULE));
  assert.equal(count(r.out, "gen-graphify.mjs -p ."), 1);
  assert.equal(exists(dir, "apps/api/.husky"), false);
  assert.equal(exists(dir, "apps/api/.claude"), false);
});

// ─── 실제 git push ──────────────────────────────────────────────────────────

// graphify는 가짜 실행 파일로 대체한다. PATH를 시스템 경로로 좁혀 PC에 설치된 graphify를 가린다.
function repo({ graphify = "ok", ownHook } = {}) {
  const base = tmp();
  const dir = path.join(base, "work");
  const home = path.join(base, "home");
  fs.mkdirSync(dir);
  fs.mkdirSync(path.join(home, ".local/bin"), { recursive: true });
  if (graphify) {
    const bin = path.join(home, ".local/bin/graphify");
    fs.writeFileSync(
      bin,
      `#!/bin/sh\ncat >/dev/null\n[ ${graphify} = ok ] || exit 1\nmkdir -p graphify-out && echo {} >graphify-out/graph.json\n`,
    );
    fs.chmodSync(bin, 0o755);
  }
  const env = {
    HOME: home,
    PATH: "/usr/bin:/bin",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "t",
    GIT_AUTHOR_EMAIL: "t@example.invalid",
    GIT_COMMITTER_NAME: "t",
    GIT_COMMITTER_EMAIL: "t@example.invalid",
  };
  const git = (...args) => {
    const r = spawnSync("git", args, { cwd: dir, encoding: "utf8", env });
    assert.equal(r.status, 0, `git ${args.join(" ")}\n${r.stderr}`);
    return r.stdout + r.stderr;
  };
  git("init", "-q", "-b", "trunk");
  git("init", "-q", "--bare", path.join(base, "remote.git"));
  git("remote", "add", "origin", path.join(base, "remote.git"));
  git("config", "core.hooksPath", ".husky");
  if (ownHook) put(dir, { [HOOK]: ownHook });
  assert.equal(gen(dir).code, 0);

  const commit = (files) => {
    put(dir, files);
    git("add", "-A");
    git("commit", "-q", "-m", "x");
  };
  const push = () => git("push", "origin", "HEAD:trunk");
  const markSemantic = () =>
    put(dir, {
      "graphify-out/.kelo_semantic_commit": git("rev-parse", "HEAD"),
    });
  return { dir, git, commit, push, markSemantic };
}

const UPDATED = /graphify: 그래프 갱신/;
const SKIPPED = /변경 없음, 건너뜀/;
const lines = (n) => "line\n".repeat(n);

test("push: 코드·문서가 바뀐 경우에만 갱신하고 그래프는 추적되지 않는다", () => {
  const { git, commit, push } = repo();
  commit({ "a.ts": "1\n" });
  assert.match(push(), UPDATED);
  commit({ "note.txt": "x\n" });
  assert.match(push(), SKIPPED);
  commit({ "docs/a.md": "x\n" });
  assert.match(push(), UPDATED);
  commit({ "a.ts": "2\n" });
  assert.match(push(), UPDATED);
  assert.equal(git("status", "--porcelain"), "");
});

test("push: 문서 변경이 누적 100줄부터 의미 분석을 안내한다", () => {
  const { dir, commit, push, markSemantic } = repo();
  commit({ "a.md": lines(500) });
  assert.doesNotMatch(push(), /--update 필요/); // 첫 분석 전에는 안내하지 않는다
  markSemantic();
  commit({ "b.md": lines(99) });
  assert.doesNotMatch(push(), /--update 필요/);
  commit({ "c.md": lines(1) });
  assert.match(push(), /누적 100줄: \/graphify --update 필요/);
  commit({ "note.txt": "x\n" });
  assert.match(push(), /누적 100줄/); // 분석할 때까지 계속 안내
  markSemantic();
  commit({ "note.txt": "y\n" });
  assert.doesNotMatch(push(), /--update 필요/);
  put(dir, { "graphify-out/.kelo_semantic_commit": "f".repeat(40) });
  commit({ "note.txt": "z\n" });
  assert.match(push(), /기준 커밋을 찾을 수 없음/);
});

test("push: graphify가 없거나 실패해도 push는 되고, 실패는 다음에 재시도한다", () => {
  const missing = repo({ graphify: null });
  missing.commit({ "a.ts": "1\n" });
  assert.match(missing.push(), /graphify 미설치/);

  const failing = repo({ graphify: "fail" });
  failing.commit({ "a.ts": "1\n" });
  assert.match(failing.push(), /갱신 실패/);
  failing.commit({ "note.txt": "x\n" });
  assert.match(failing.push(), /갱신 실패/);
});

test("push: 프로젝트의 기존 hook이 stdin을 그대로 받고 push를 막을 수 있다", () => {
  const { dir, commit, push } = repo({
    ownHook: "#!/bin/sh\ncat >stdin.txt\n[ ! -f block ] || exit 1\n",
  });
  commit({ "a.ts": "1\n", ".gitignore": "graphify-out/\nstdin.txt\n" });
  push();
  assert.match(read(dir, "stdin.txt"), /refs\/heads\/trunk/);
  commit({ block: "", "a.ts": "2\n" });
  assert.throws(push, /failed to push/);
});
