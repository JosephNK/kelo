#!/usr/bin/env node
// =============================================================================
// Wires graphify (local knowledge graph) into a project's git pre-push hook.
// Run by /kelo:setup (scripts/kelo.mjs) from the `graphify` key in the
// project's kelo.yaml; also usable on its own.
//
// Writes into <output-dir>:
//   <hooks-dir>/pre-push             ← rules/common/graphify-pre-push.sh, as a
//                                     marked block. Existing content is kept;
//                                     the block goes first so an `exit`/`exec`
//                                     in the project's own hook can't skip it.
//   .claude/rules/kelo-graphify.md  ← rules/common/graphify.md (overwritten)
//   .gitignore, .graphifyignore     ← entries appended when missing
//
// --remove deletes the hook block (and the hook file if nothing else is left)
// and the rule file. Ignore entries and graphify-out/ are kept: an existing
// graph must not suddenly show up as untracked files.
//
// graphify itself is never installed here — the hook only prints a hint.
//
// Usage:
//   gen-graphify.mjs -p <output-dir> [--hooks-dir .husky|.githooks] [--remove]
// =============================================================================

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { ensureGitRepo, normalizePath } from "./common.mjs";
import {
  GITHOOKS_DIR,
  HUSKY_DIR,
  readIfExists,
  removeBlock,
  renderHook,
  writeIfChanged,
} from "./hook-block.mjs";

const COMMON_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../rules/common",
);
const RULE_FILE = path.join(".claude", "rules", "kelo-graphify.md");

const GITIGNORE_BLOCK =
  "# kelo: graphify 그래프 — 각자 로컬에서 생성 (graphify update .)\ngraphify-out/\n";
const GRAPHIFYIGNORE_MARK = "# kelo: 문서 의미 분석(LLM) 대상에서 이미지 제외";
const GRAPHIFYIGNORE_BLOCK = `${GRAPHIFYIGNORE_MARK}\n*.png\n*.jpg\n*.jpeg\n*.gif\n*.webp\n*.svg\n`;

const HELP = `Usage: gen-graphify.mjs -p <output-dir> [--hooks-dir <dir>] [--remove]

Updates the graphify graph on git push when code or docs changed.

Options:
  -p <dir>     Project root (required)
  --hooks-dir  .husky (default) or .githooks (repositories without Node)
  --remove     Remove the pre-push block and the rule file
               (ignore entries and graphify-out/ are kept)
  -h, --help   Show this help
`;

function fail(message) {
  process.stderr.write(`Error: ${message}\n`);
  process.exit(1);
}

function parseArgs(argv) {
  const args = { outputDir: "", hooksDir: HUSKY_DIR, remove: false };
  const rest = argv.slice(2);
  while (rest.length > 0) {
    const a = rest.shift();
    if (a === "-p") args.outputDir = rest.shift() ?? "";
    else if (a === "--hooks-dir") args.hooksDir = rest.shift() ?? "";
    else if (a === "--remove") args.remove = true;
    else if (a === "-h" || a === "--help") {
      process.stdout.write(HELP);
      process.exit(0);
    } else fail(`Unknown option: ${a}\n${HELP}`);
  }
  if (!args.outputDir) fail(`-p <output-dir> is required\n${HELP}`);
  if (![HUSKY_DIR, GITHOOKS_DIR].includes(args.hooksDir))
    fail(`--hooks-dir must be ${HUSKY_DIR} or ${GITHOOKS_DIR}`);
  return args;
}

function appendBlock(file, block, isPresent) {
  const before = readIfExists(file);
  if (isPresent(before)) {
    process.stdout.write(`Unchanged: ${file}\n`);
    return;
  }
  const after = before ? `${before.replace(/\n*$/, "\n")}\n${block}` : block;
  writeIfChanged(file, after);
}

function enable(root, hookFile) {
  const block = fs.readFileSync(
    path.join(COMMON_DIR, "graphify-pre-push.sh"),
    "utf8",
  );
  writeIfChanged(hookFile, renderHook(hookFile, "graphify", block), 0o755);

  const ruleFile = path.join(root, RULE_FILE);
  const rule = fs.readFileSync(path.join(COMMON_DIR, "graphify.md"), "utf8");
  writeIfChanged(ruleFile, rule);

  appendBlock(path.join(root, ".gitignore"), GITIGNORE_BLOCK, (s) =>
    /^\/?graphify-out\/?[ \t]*\r?$/m.test(s),
  );
  appendBlock(path.join(root, ".graphifyignore"), GRAPHIFYIGNORE_BLOCK, (s) =>
    s.includes(GRAPHIFYIGNORE_MARK),
  );
}

function remove(root, hookFile) {
  removeBlock(hookFile, "graphify");

  const ruleFile = path.join(root, RULE_FILE);
  if (!fs.existsSync(ruleFile)) {
    process.stdout.write(`Not found: ${ruleFile}\n`);
    return;
  }
  fs.rmSync(ruleFile);
  process.stdout.write(`Removed: ${ruleFile}\n`);
  const rulesDir = path.dirname(ruleFile);
  if (fs.readdirSync(rulesDir).length === 0) fs.rmdirSync(rulesDir);
}

function main() {
  const args = parseArgs(process.argv);
  let root;
  try {
    ensureGitRepo(args.outputDir);
    root = normalizePath(args.outputDir);
  } catch (err) {
    fail(err.message);
  }
  const hookFile = path.join(root, args.hooksDir, "pre-push");
  try {
    if (args.remove) remove(root, hookFile);
    else enable(root, hookFile);
  } catch (err) {
    fail(err.message);
  }
}

main();
