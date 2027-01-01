#!/usr/bin/env node
// =============================================================================
// Wires the Python / Go checks into the repository's git hooks. Run once per
// repository by /kelo:setup (scripts/kelo.mjs) after every pipeline step.
//
//   --hooks-dir .githooks  repository without Node: pre-commit (lint) and
//                          commit-msg (Conventional Commits) shell hooks, and
//                          `git config core.hooksPath .githooks` for this clone
//   --hooks-dir .husky     repository already on husky: pre-commit only —
//                          commit messages are left to commitlint
//
// Each hook gets a marked block (scripts/hook-block.mjs); the project's own hook
// content is kept. core.hooksPath is only set when that cannot disable hooks the
// repository already uses.
//
// Usage:
//   gen-githooks.mjs -p <repo-root> --hooks-dir <.githooks|.husky> --project <python|go>:<path>...
// =============================================================================

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import commitlint from "../rules/common/commitlint.config.mjs";
import { ensureGitRepo, normalizePath } from "./common.mjs";
import {
  GITHOOKS_DIR,
  HUSKY_DIR,
  readIfExists,
  renderHook,
  stripBlock,
  writeIfChanged,
} from "./hook-block.mjs";

const RULES_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../rules",
);
// @commitlint/config-conventional의 header-max-length 기본값
const HEADER_MAX_LENGTH = 100;
const FRAMEWORKS = ["python", "go"];

function parseProject(value) {
  const at = value.indexOf(":");
  const framework = value.slice(0, at);
  if (at < 0 || !FRAMEWORKS.includes(framework))
    throw new Error(
      `--project는 <${FRAMEWORKS.join("|")}>:<path> (현재: ${value})`,
    );
  return { framework, path: value.slice(at + 1) };
}

function parseArgs(argv) {
  const args = { root: "", hooksDir: "", projects: [] };
  const rest = argv.slice(2);
  while (rest.length) {
    const a = rest.shift();
    const value = rest.shift();
    if (!value) throw new Error(`${a}: 값이 필요합니다`);
    if (a === "-p") args.root = value;
    else if (a === "--hooks-dir") args.hooksDir = value;
    else if (a === "--project") args.projects.push(parseProject(value));
    else throw new Error(`Unknown option: ${a}`);
  }
  if (!args.root || !args.projects.length)
    throw new Error(
      "-p <repo-root>와 --project <framework>:<path>가 필요합니다",
    );
  if (![GITHOOKS_DIR, HUSKY_DIR].includes(args.hooksDir))
    throw new Error(`--hooks-dir는 ${GITHOOKS_DIR} | ${HUSKY_DIR}`);
  return args;
}

const shellQuote = (s) => `'${s.replaceAll("'", "'\\''")}'`;

function git(root, ...args) {
  const r = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : "";
}

function activate(root) {
  const manual = `git config core.hooksPath ${GITHOOKS_DIR}`;
  const note = (why) =>
    process.stdout.write(
      `  Note:      ${why} — core.hooksPath를 바꾸지 않았습니다. 기존 hook을 ${GITHOOKS_DIR}/로 옮긴 뒤 실행하세요: ${manual}\n`,
    );

  const top = git(root, "rev-parse", "--show-toplevel");
  if (!top || fs.realpathSync(top) !== fs.realpathSync(root)) {
    process.stdout.write(
      `  Note:      ${root}는 git 저장소 루트가 아니라 hook을 켜지 않았습니다.\n`,
    );
    return;
  }
  const current = git(root, "config", "core.hooksPath");
  if (current === GITHOOKS_DIR) {
    process.stdout.write(`Unchanged: core.hooksPath (${GITHOOKS_DIR})\n`);
    return;
  }
  if (current) return note(`이미 다른 hook 경로(${current})를 씁니다`);
  const defaultDir = path.resolve(
    root,
    git(root, "rev-parse", "--git-common-dir"),
    "hooks",
  );
  const existing = fs.existsSync(defaultDir)
    ? fs.readdirSync(defaultDir).filter((f) => !f.endsWith(".sample"))
    : [];
  if (existing.length)
    return note(`.git/hooks에 기존 hook(${existing.join(", ")})이 있습니다`);
  git(root, "config", "core.hooksPath", GITHOOKS_DIR);
  process.stdout.write(`Updated: core.hooksPath → ${GITHOOKS_DIR}\n`);
}

function main() {
  const args = parseArgs(process.argv);
  ensureGitRepo(args.root);
  const root = normalizePath(args.root);
  const dir = path.join(root, args.hooksDir);
  const source = (name) => fs.readFileSync(path.join(RULES_DIR, name), "utf8");

  // git 저장소 루트 기준 경로로 넣는다 (루트가 저장소 하위 폴더인 example에서도 맞게)
  const top = git(root, "rev-parse", "--show-toplevel") || root;
  const prefix = path.relative(fs.realpathSync(top), fs.realpathSync(root));
  const quotedProjects = (framework) =>
    args.projects
      .filter((p) => p.framework === framework)
      .map((p) =>
        shellQuote(
          path.posix.join(prefix.split(path.sep).join("/"), p.path) || ".",
        ),
      )
      .join(" ");

  // 모두 만들어 본 뒤에 쓴다 — 손상된 블록이 있으면 아무것도 바꾸지 않는다
  const rendered = [];
  const preCommit = path.join(dir, "pre-commit");
  let preCommitContent = readIfExists(preCommit);
  for (const framework of FRAMEWORKS) {
    const projects = quotedProjects(framework);
    if (!projects) continue;
    const block = source(`${framework}/base/pre-commit.sh`).replaceAll(
      "{{PROJECTS}}",
      () => projects,
    );
    preCommitContent = renderHook(
      preCommit,
      framework,
      block,
      preCommitContent,
    );
  }
  rendered.push([preCommit, preCommitContent]);

  if (args.hooksDir === GITHOOKS_DIR) {
    const commitMsg = path.join(dir, "commit-msg");
    const block = source("common/commit-msg.sh")
      .replaceAll("{{TYPES}}", commitlint.rules["type-enum"][2].join("|"))
      .replaceAll("{{MAX_LENGTH}}", String(HEADER_MAX_LENGTH));
    // 2.9.x까지는 같은 검사를 kelo-python 블록으로 넣었다 — 두 번 돌지 않게 지운다
    const current = stripBlock(readIfExists(commitMsg), "python", commitMsg);
    rendered.push([
      commitMsg,
      renderHook(commitMsg, "commit-msg", block, current),
    ]);
  }
  for (const [file, content] of rendered) writeIfChanged(file, content, 0o755);

  if (args.hooksDir === GITHOOKS_DIR) activate(root);
}

try {
  main();
} catch (err) {
  process.stderr.write(`Error: ${err.message}\n`);
  process.exit(1);
}
