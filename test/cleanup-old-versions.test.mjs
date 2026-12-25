// 플러그인 캐시 정리 hook: 다른 세션이 쓰는 버전이나 새로 설치된 버전을 지우지 않는지.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const HOOK = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../hooks/cleanup-old-versions.sh",
);
const DAY = 86_400_000;
const tmpDirs = [];
after(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
});

/** versions: { "<버전>": .orphaned_at 내용 | null(표시 없음) } → hook 실행 뒤 남은 폴더 */
function cleanup(running, versions, cache = ".claude/plugins/cache/kelo/kelo") {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "kelo-cache-"));
  tmpDirs.push(home);
  const dir = path.join(home, cache);
  for (const [name, orphanedAt] of Object.entries(versions)) {
    fs.mkdirSync(path.join(dir, name), { recursive: true });
    if (orphanedAt !== null)
      fs.writeFileSync(path.join(dir, name, ".orphaned_at"), `${orphanedAt}`);
  }
  const r = spawnSync("bash", [HOOK], {
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PLUGIN_ROOT: path.join(dir, running) },
  });
  assert.equal(r.status, 0, r.stderr);
  return fs.readdirSync(dir).sort();
}

const old = () => Date.now() - 8 * DAY;
const recent = () => Date.now() - 6 * DAY;

test("구버전 세션은 새로 설치된 버전을 지우지 않는다", () => {
  assert.deepEqual(cleanup("2.8.2", { "2.8.2": old(), "2.9.0": null }), [
    "2.8.2",
    "2.9.0",
  ]);
  // 표시가 있어도 더 높은 버전은 남긴다 (문자열이 아니라 숫자로 비교)
  assert.deepEqual(cleanup("2.9.0", { "2.9.0": null, "2.10.0": old() }), [
    "2.10.0",
    "2.9.0",
  ]);
});

test("미사용 표시 후 7일이 지난 낮은 버전만 지운다", () => {
  assert.deepEqual(
    cleanup("2.10.0", {
      "2.10.0": null,
      "2.9.0": recent(),
      "2.8.2": old(),
      "1.12.30": old(),
      "2.7.0": null,
    }),
    ["2.10.0", "2.7.0", "2.9.0"],
  );
});

test("판단할 수 없는 폴더와 kelo 캐시 밖은 건드리지 않는다", () => {
  assert.deepEqual(
    cleanup("2.9.0", { "2.9.0": null, unknown: old(), "2.8.0": "abc" }),
    ["2.8.0", "2.9.0", "unknown"],
  );
  assert.deepEqual(
    cleanup("2.9.0", { "2.9.0": null, "2.8.0": old() }, "other/kelo/kelo"),
    ["2.8.0", "2.9.0"],
  );
});
