#!/usr/bin/env node
// =============================================================================
// Applies kelo's ruff rules to a Python project.
//
// Writes into <output-dir>:
//   .kelo/ruff.toml  ← rules/python/base/ruff.toml (always overwritten)
//   .kelo/lint.sh    ← rules/python/base/lint.sh   (always overwritten)
//   ruff.toml        ← `extend = ".kelo/ruff.toml"`; project-owned, created only
//                      when the project has no ruff config yet
//
// An existing ruff config (ruff.toml, .ruff.toml, [tool.ruff] in pyproject.toml)
// is never edited: ruff reads only the closest config file, so adding ruff.toml
// next to [tool.ruff] would silently disable the project's settings.
//
// Usage:
//   gen-ruff.mjs -p <output-dir>
// =============================================================================

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { ensureGitRepo, normalizePath } from "../common.mjs";
import { readIfExists, writeIfChanged } from "../hook-block.mjs";
import { RUFF_VERSION } from "./ruff-version.mjs";

const BASE_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../rules/python/base",
);
const EXTEND_RE = /^\s*extend\s*=\s*["'](?:\.\/)?\.kelo\/ruff\.toml["']/m;
const PROJECT_CONFIG = `# 프로젝트 전용 ruff 설정 (kelo는 이 파일을 다시 쓰지 않는다)
extend = ".kelo/ruff.toml"

# 규칙 추가 예:
# [lint]
# extend-select = ["SIM"]
`;

function parseArgs(argv) {
  const [flag, dir, ...extra] = argv.slice(2);
  if (flag !== "-p" || !dir || extra.length) {
    process.stderr.write("Usage: gen-ruff.mjs -p <output-dir>\n");
    process.exit(flag === "-h" || flag === "--help" ? 0 : 1);
  }
  return dir;
}

function existingConfig(root) {
  for (const name of [".ruff.toml", "ruff.toml"]) {
    if (fs.existsSync(path.join(root, name))) return name;
  }
  const pyproject = readIfExists(path.join(root, "pyproject.toml"));
  return /^\s*\[tool\.ruff[\].]/m.test(pyproject) ? "pyproject.toml" : null;
}

function main() {
  let root;
  try {
    const dir = parseArgs(process.argv);
    ensureGitRepo(dir);
    root = normalizePath(dir);
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n`);
    process.exit(1);
  }

  const source = (name) => fs.readFileSync(path.join(BASE_DIR, name), "utf8");
  writeIfChanged(path.join(root, ".kelo/ruff.toml"), source("ruff.toml"));
  writeIfChanged(
    path.join(root, ".kelo/lint.sh"),
    source("lint.sh").replaceAll("{{RUFF_VERSION}}", RUFF_VERSION),
    0o755,
  );

  const config = existingConfig(root);
  if (!config) {
    writeIfChanged(path.join(root, "ruff.toml"), PROJECT_CONFIG);
    return;
  }
  process.stdout.write(
    `Preserved: ${path.join(root, config)} (user-owned, untouched)\n`,
  );
  if (!EXTEND_RE.test(readIfExists(path.join(root, config)))) {
    const where =
      config === "pyproject.toml" ? "[tool.ruff]" : `${config} 최상위`;
    process.stdout.write(
      `  Note:      기존 ruff 설정만 적용됩니다. kelo 규칙을 쓰려면 ${where}에 extend = ".kelo/ruff.toml"을 추가하세요.\n`,
    );
  }
}

main();
