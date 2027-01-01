// 임시 git 저장소에서 kelo setup과 실제 git commit을 돌려 보는 테스트 도우미.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after } from "node:test";
import { fileURLToPath } from "node:url";

export const KELO = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../scripts/kelo.mjs",
);

const tmpDirs = [];
after(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
});

export function put(dir, files) {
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

export function repo(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kelo-repo-"));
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
