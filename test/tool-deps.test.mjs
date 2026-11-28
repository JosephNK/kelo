// kelo 커맨드·에이전트의 외부 도구 확인·설치 (scripts/tool-deps.mjs). 실제 명령은 실행하지 않는다.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";

import { checkToolDeps, installToolDeps } from "../scripts/tool-deps.mjs";

const tmpDirs = [];
after(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
});
function tmp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kelo-tool-deps-"));
  tmpDirs.push(dir);
  return dir;
}

// 명령 앞부분별 응답을 정해 둔 가짜 run. 호출 기록을 남긴다.
function fakeRun(responses) {
  const calls = [];
  const run = (cmd, args) => {
    const key = [cmd, ...args].join(" ");
    calls.push(key);
    const hit = Object.entries(responses).find(([k]) => key.startsWith(k));
    return hit
      ? { stdout: "", stderr: "", status: 0, ...hit[1] }
      : { status: 127, stdout: "", stderr: "not found" };
  };
  return { run, calls };
}

const plugins = (...ids) => ({
  stdout: JSON.stringify(ids.map((id) => ({ id, enabled: true }))),
});
const byId = (list) => Object.fromEntries(list.map((s) => [s.id, s]));
const ALL = ["setup", "orchestration", "prd"];

test("scope별로 확인 대상이 나뉜다", () => {
  const { run } = fakeRun({ "claude plugin list --json": plugins() });
  const ids = (scopes) =>
    checkToolDeps({ run, home: tmp(), projectDir: tmp(), scopes }).map(
      (s) => s.id,
    );
  assert.deepEqual(ids(["setup"]), ["context7-plugin"]);
  assert.deepEqual(ids(["prd"]), ["context7-plugin", "last30days-plugin"]);
  assert.deepEqual(ids(["orchestration"]), [
    "open-code-review-plugin",
    "ocr-cli",
    "security-audit-skill",
  ]);
});

test("모두 있으면 installed: true, context7 인증 상태도 본다", () => {
  const home = tmp();
  fs.mkdirSync(path.join(home, ".claude/skills/security-audit"), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(home, ".claude/skills/security-audit/SKILL.md"),
    "x",
  );
  const { run } = fakeRun({
    "claude plugin list --json": plugins(
      "context7@anthropic-plugin-directory",
      "last30days@last30days-skill",
      "open-code-review@open-code-review",
    ),
    "claude mcp list": {
      stdout: "plugin:context7:context7: https://x (HTTP) - ✔ Connected\n",
    },
    "python3.13 --version": { stdout: "Python 3.13.1\n" },
    "ocr --version": { stdout: "open-code-review v1\nbuilt at: x\n" },
  });
  const s = byId(checkToolDeps({ run, home, projectDir: tmp(), scopes: ALL }));
  for (const id of Object.keys(s)) assert.equal(s[id].installed, true, id);
  assert.equal(s["context7-plugin"].auth, "connected");
  assert.equal(s["context7-plugin"].action, undefined);
  assert.match(s["last30days-plugin"].python, /python3\.13/);
  assert.equal(s["ocr-cli"].detail, "open-code-review v1");
});

test("context7 인증이 필요하면 action으로 안내한다", () => {
  const { run } = fakeRun({
    "claude plugin list --json": plugins("context7@anthropic-plugin-directory"),
    "claude mcp list": {
      stdout:
        "plugin:context7:context7: https://x (HTTP) - ! Needs authentication\n",
    },
  });
  const [c7] = checkToolDeps({
    run,
    home: tmp(),
    projectDir: tmp(),
    scopes: ["setup"],
  });
  assert.equal(c7.auth, "needs-auth");
  assert.match(c7.action, /\/mcp/);
});

test("last30days: Python 3.12 이상이 없으면 action으로 안내한다", () => {
  const { run } = fakeRun({
    "claude plugin list --json": plugins(),
    "python3 --version": { stdout: "Python 3.9.6\n" },
  });
  const s = byId(
    checkToolDeps({ run, home: tmp(), projectDir: tmp(), scopes: ["prd"] }),
  );
  assert.equal(s["last30days-plugin"].installed, false);
  assert.equal(s["last30days-plugin"].python, "없음");
  assert.match(s["last30days-plugin"].action, /Python 3\.12/);
});

test("없으면 false, plugin list 실패면 null, 비활성화는 false", () => {
  const failing = fakeRun({ "claude plugin list --json": { status: 1 } });
  const s = byId(
    checkToolDeps({
      run: failing.run,
      home: tmp(),
      projectDir: tmp(),
      scopes: ALL,
    }),
  );
  assert.equal(s["open-code-review-plugin"].installed, null);
  assert.equal(s["ocr-cli"].installed, false);
  assert.equal(s["security-audit-skill"].installed, false);

  const disabled = fakeRun({
    "claude plugin list --json": {
      stdout: JSON.stringify([{ id: "open-code-review@x", enabled: false }]),
    },
  });
  const [ocr] = checkToolDeps({
    run: disabled.run,
    home: tmp(),
    projectDir: tmp(),
    scopes: ["orchestration"],
  });
  assert.equal(ocr.installed, false);
});

test("프로젝트 범위 security-audit 스킬도 인정한다", () => {
  const projectDir = tmp();
  fs.mkdirSync(path.join(projectDir, ".claude/skills/security-audit"), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(projectDir, ".claude/skills/security-audit/SKILL.md"),
    "x",
  );
  const s = byId(
    checkToolDeps({
      run: fakeRun({}).run,
      home: tmp(),
      projectDir,
      scopes: ["orchestration"],
    }),
  );
  assert.equal(s["security-audit-skill"].installed, true);
});

test("플러그인 설치: 마켓플레이스가 없을 때만 add", () => {
  const without = fakeRun({
    "claude plugin list --json": plugins(),
    "claude plugin marketplace list --json": { stdout: "[]" },
    "claude plugin marketplace add": {},
    "claude plugin install": {},
  });
  installToolDeps(["last30days-plugin"], {
    run: without.run,
    home: tmp(),
    projectDir: tmp(),
    log: () => {},
  });
  assert.ok(
    without.calls.includes(
      "claude plugin marketplace add mvanhorn/last30days-skill",
    ),
  );
  assert.ok(
    without.calls.includes("claude plugin install last30days@last30days-skill"),
  );

  const withMarket = fakeRun({
    "claude plugin list --json": plugins(),
    "claude plugin marketplace list --json": {
      stdout: JSON.stringify([{ name: "open-code-review" }]),
    },
    "claude plugin install": {},
  });
  installToolDeps(["open-code-review-plugin"], {
    run: withMarket.run,
    home: tmp(),
    projectDir: tmp(),
    log: () => {},
  });
  assert.ok(
    !withMarket.calls.some((c) =>
      c.startsWith("claude plugin marketplace add"),
    ),
  );
});

test("context7 설치는 마켓플레이스 등록 없이 기본 디렉터리에서", () => {
  const { run, calls } = fakeRun({
    "claude plugin list --json": plugins(),
    "claude plugin install": {},
  });
  const lines = [];
  installToolDeps(["context7-plugin"], {
    run,
    home: tmp(),
    projectDir: tmp(),
    log: (m) => lines.push(m),
  });
  assert.ok(
    calls.includes("claude plugin install context7@anthropic-plugin-directory"),
  );
  assert.ok(!calls.some((c) => c.startsWith("claude plugin marketplace")));
  assert.ok(
    lines.some((l) => /\/mcp/.test(l)),
    "인증 안내를 출력한다",
  );
});

test("이미 설치된 것은 건너뛰고, 실패는 결과로 돌려준다", () => {
  const { run, calls } = fakeRun({ "ocr --version": { stdout: "v1" } });
  const ok = installToolDeps(["ocr-cli"], {
    run,
    home: tmp(),
    projectDir: tmp(),
    log: () => {},
  });
  assert.deepEqual(ok, [{ id: "ocr-cli", ok: true, skipped: true }]);
  assert.ok(!calls.some((c) => c.startsWith("npm")));

  const failing = fakeRun({
    "npm install -g": { status: 1, stderr: "EACCES" },
  });
  const [r] = installToolDeps(["ocr-cli"], {
    run: failing.run,
    home: tmp(),
    projectDir: tmp(),
    log: () => {},
  });
  assert.equal(r.ok, false);
  assert.match(r.error, /EACCES/);
});

test("security-audit 스킬 설치: clone한 skills/security-audit를 ~/.claude/skills로 복사", () => {
  const home = tmp();
  const run = (cmd, args) => {
    if (cmd === "git" && args[0] === "clone") {
      const dest = args.at(-1);
      fs.mkdirSync(path.join(dest, "skills/security-audit"), {
        recursive: true,
      });
      fs.writeFileSync(
        path.join(dest, "skills/security-audit/SKILL.md"),
        "skill",
      );
      fs.writeFileSync(path.join(dest, "LICENSE"), "MIT");
      return { status: 0, stdout: "", stderr: "" };
    }
    if (cmd === "git" && args.includes("rev-parse"))
      return { status: 0, stdout: "abc123\n", stderr: "" };
    return { status: 127, stdout: "", stderr: "" };
  };
  const [r] = installToolDeps(["security-audit-skill"], {
    run,
    home,
    projectDir: tmp(),
    log: () => {},
  });
  assert.equal(r.ok, true);
  const dest = path.join(home, ".claude/skills/security-audit");
  assert.equal(fs.readFileSync(path.join(dest, "SKILL.md"), "utf8"), "skill");
  assert.equal(fs.readFileSync(path.join(dest, "LICENSE"), "utf8"), "MIT");
  assert.match(fs.readFileSync(path.join(dest, ".source"), "utf8"), /abc123/);
});

test("알 수 없는 id는 거부", () => {
  assert.throws(
    () => installToolDeps(["nope"], { run: () => ({}), log: () => {} }),
    /알 수 없는 id/,
  );
});
