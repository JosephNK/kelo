// 오케스트레이션 에이전트 외부 도구 확인·설치 (scripts/agent-deps.mjs). 실제 명령은 실행하지 않는다.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";

import { checkAgentDeps, installAgentDeps } from "../scripts/agent-deps.mjs";

const tmpDirs = [];
after(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
});
function tmp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kelo-agent-deps-"));
  tmpDirs.push(dir);
  return dir;
}

// 명령별 응답을 정해 둔 가짜 run. 호출 기록을 남긴다.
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

const byId = (list) => Object.fromEntries(list.map((s) => [s.id, s]));

test("모두 있으면 installed: true", () => {
  const home = tmp();
  fs.mkdirSync(path.join(home, ".claude/skills/security-audit"), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(home, ".claude/skills/security-audit/SKILL.md"),
    "x",
  );
  const { run } = fakeRun({
    "claude plugin list --json": {
      stdout: JSON.stringify([
        { id: "open-code-review@open-code-review", enabled: true },
      ]),
    },
    "ocr --version": { stdout: "open-code-review v1\nbuilt at: x\n" },
  });
  const s = byId(checkAgentDeps({ run, home, projectDir: tmp() }));
  assert.equal(s["open-code-review-plugin"].installed, true);
  assert.equal(s["ocr-cli"].installed, true);
  assert.equal(s["ocr-cli"].detail, "open-code-review v1");
  assert.equal(s["security-audit-skill"].installed, true);
});

test("없으면 installed: false, plugin list 실패면 null", () => {
  const { run } = fakeRun({ "claude plugin list --json": { status: 1 } });
  const s = byId(checkAgentDeps({ run, home: tmp(), projectDir: tmp() }));
  assert.equal(s["open-code-review-plugin"].installed, null);
  assert.equal(s["ocr-cli"].installed, false);
  assert.equal(s["security-audit-skill"].installed, false);
});

test("비활성화된 플러그인은 설치되지 않은 것으로 본다", () => {
  const { run } = fakeRun({
    "claude plugin list --json": {
      stdout: JSON.stringify([
        { id: "open-code-review@other", enabled: false },
      ]),
    },
  });
  const s = byId(checkAgentDeps({ run, home: tmp(), projectDir: tmp() }));
  assert.equal(s["open-code-review-plugin"].installed, false);
});

test("프로젝트 범위 스킬도 인정한다", () => {
  const projectDir = tmp();
  fs.mkdirSync(path.join(projectDir, ".claude/skills/security-audit"), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(projectDir, ".claude/skills/security-audit/SKILL.md"),
    "x",
  );
  const { run } = fakeRun({});
  const s = byId(checkAgentDeps({ run, home: tmp(), projectDir }));
  assert.equal(s["security-audit-skill"].installed, true);
});

test("플러그인 설치: 마켓플레이스가 없을 때만 add", () => {
  const without = fakeRun({
    "claude plugin list --json": { stdout: "[]" },
    "claude plugin marketplace list --json": { stdout: "[]" },
    "claude plugin marketplace add": {},
    "claude plugin install": {},
  });
  installAgentDeps(["open-code-review-plugin"], {
    run: without.run,
    home: tmp(),
    projectDir: tmp(),
    log: () => {},
  });
  assert.ok(
    without.calls.includes(
      "claude plugin marketplace add alibaba/open-code-review",
    ),
  );
  assert.ok(
    without.calls.includes(
      "claude plugin install open-code-review@open-code-review",
    ),
  );

  const withMarket = fakeRun({
    "claude plugin list --json": { stdout: "[]" },
    "claude plugin marketplace list --json": {
      stdout: JSON.stringify([{ name: "open-code-review" }]),
    },
    "claude plugin install": {},
  });
  installAgentDeps(["open-code-review-plugin"], {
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

test("이미 설치된 것은 건너뛰고, 실패는 결과로 돌려준다", () => {
  const { run, calls } = fakeRun({
    "ocr --version": { stdout: "v1" },
    "npm install -g": { status: 1, stderr: "EACCES" },
  });
  const ok = installAgentDeps(["ocr-cli"], {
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
  const [r] = installAgentDeps(["ocr-cli"], {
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
  const [r] = installAgentDeps(["security-audit-skill"], {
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
    () => installAgentDeps(["nope"], { run: () => ({}), log: () => {} }),
    /알 수 없는 id/,
  );
});
