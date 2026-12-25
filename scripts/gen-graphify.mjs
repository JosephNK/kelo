#!/usr/bin/env node
// =============================================================================
// Wires graphify (local knowledge graph) into a project's git pre-push hook.
// Run by /kelo:setup (scripts/kelo.mjs) from the `graphify` key in the
// project's kelo.yaml; also usable on its own.
//
// Writes into <output-dir>:
//   .husky/pre-push                 ← rules/common/graphify-pre-push.sh, as a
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
//   gen-graphify.mjs -p <output-dir> [--remove]
// =============================================================================

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { ensureGitRepo, normalizePath } from "./common.mjs";

const COMMON_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../rules/common",
);
const HOOK_FILE = path.join(".husky", "pre-push");
const RULE_FILE = path.join(".claude", "rules", "kelo-graphify.md");
const START = "# kelo-graphify-start";
const END = "# kelo-graphify-end";
const BLOCK_RE =
  /^# kelo-graphify-start[^\n]*\n[\s\S]*?^# kelo-graphify-end[^\n]*(?:\n|$)/m;

const GITIGNORE_BLOCK =
  "# kelo: graphify 그래프 — 각자 로컬에서 생성 (graphify update .)\ngraphify-out/\n";
const GRAPHIFYIGNORE_MARK = "# kelo: 문서 의미 분석(LLM) 대상에서 이미지 제외";
const GRAPHIFYIGNORE_BLOCK = `${GRAPHIFYIGNORE_MARK}\n*.png\n*.jpg\n*.jpeg\n*.gif\n*.webp\n*.svg\n`;

const HELP = `Usage: gen-graphify.mjs -p <output-dir> [--remove]

Updates the graphify graph on git push when code or docs changed.

Options:
  -p <dir>     Project root (required)
  --remove     Remove the pre-push block and the rule file
               (ignore entries and graphify-out/ are kept)
  -h, --help   Show this help
`;

function fail(message) {
  process.stderr.write(`Error: ${message}\n`);
  process.exit(1);
}

function parseArgs(argv) {
  const args = { outputDir: "", remove: false };
  const rest = argv.slice(2);
  while (rest.length > 0) {
    const a = rest.shift();
    if (a === "-p") args.outputDir = rest.shift() ?? "";
    else if (a === "--remove") args.remove = true;
    else if (a === "-h" || a === "--help") {
      process.stdout.write(HELP);
      process.exit(0);
    } else fail(`Unknown option: ${a}\n${HELP}`);
  }
  if (!args.outputDir) fail(`-p <output-dir> is required\n${HELP}`);
  return args;
}

const readIfExists = (file) =>
  fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";

// Returns the hook without kelo's block. A half-deleted block is refused:
// guessing where it ends could drop the project's own commands.
function stripBlock(hook, file) {
  const stripped = hook.replace(BLOCK_RE, "");
  if (stripped.includes(START) || stripped.includes(END)) {
    fail(
      `${file}: kelo-graphify 블록이 손상되었습니다. ${START} ~ ${END} 구간을 지우고 다시 실행하세요.`,
    );
  }
  return stripped;
}

function insertBlock(hook, block) {
  const shebang = /^#![^\n]*(?:\n|$)/.exec(hook)?.[0] ?? "";
  const head = shebang && !shebang.endsWith("\n") ? `${shebang}\n` : shebang;
  return head + block + hook.slice(shebang.length);
}

function write(file, before, after) {
  if (before === after) {
    process.stdout.write(`Unchanged: ${file}\n`);
    return;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, after);
  process.stdout.write(`${before ? "Updated" : "Generated"}: ${file}\n`);
}

function appendBlock(file, block, isPresent) {
  const before = readIfExists(file);
  if (isPresent(before)) {
    process.stdout.write(`Unchanged: ${file}\n`);
    return;
  }
  const after = before ? `${before.replace(/\n*$/, "\n")}\n${block}` : block;
  write(file, before, after);
}

function enable(root) {
  const hookFile = path.join(root, HOOK_FILE);
  const before = readIfExists(hookFile);
  const block = fs.readFileSync(
    path.join(COMMON_DIR, "graphify-pre-push.sh"),
    "utf8",
  );
  const after = insertBlock(stripBlock(before, hookFile), block);

  write(hookFile, before, after);
  fs.chmodSync(hookFile, 0o755);

  const ruleFile = path.join(root, RULE_FILE);
  const rule = fs.readFileSync(path.join(COMMON_DIR, "graphify.md"), "utf8");
  write(ruleFile, readIfExists(ruleFile), rule);

  appendBlock(path.join(root, ".gitignore"), GITIGNORE_BLOCK, (s) =>
    /^\/?graphify-out\/?[ \t]*\r?$/m.test(s),
  );
  appendBlock(path.join(root, ".graphifyignore"), GRAPHIFYIGNORE_BLOCK, (s) =>
    s.includes(GRAPHIFYIGNORE_MARK),
  );
}

function remove(root) {
  const hookFile = path.join(root, HOOK_FILE);
  const before = readIfExists(hookFile);
  const after = stripBlock(before, hookFile);
  if (before === after) {
    process.stdout.write(`Not found: ${hookFile} (kelo-graphify block)\n`);
  } else if (after.replace(/^#![^\n]*/, "").trim() === "") {
    fs.rmSync(hookFile);
    process.stdout.write(`Removed: ${hookFile}\n`);
  } else {
    write(hookFile, before, after);
  }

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
  if (args.remove) remove(root);
  else enable(root);
}

main();
