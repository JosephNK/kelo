#!/usr/bin/env node
// =============================================================================
// Applies kelo's golangci-lint rules to a Go module.
//
// Writes into <output-dir>:
//   .kelo/golangci.yml  ← rules/go/base/golangci.yml + layer rules from
//                         rules/go/base/layers.yaml (always overwritten)
//   .kelo/lint.sh       ← rules/go/base/lint.sh      (always overwritten)
//
// golangci-lint configs cannot extend another file, so a project's own
// .golangci.* is never edited: lint.sh runs it as a second pass.
//
// Usage:
//   gen-golangci.mjs -p <output-dir>
// =============================================================================

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import YAML from "yaml";

import { ensureGitRepo, normalizePath } from "../common.mjs";
import { writeIfChanged } from "../hook-block.mjs";
import { GOLANGCI_VERSION } from "./golangci-version.mjs";

const BASE_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../rules/go/base",
);
const PROJECT_CONFIGS = ["yml", "yaml", "toml", "json"].map(
  (ext) => `.golangci.${ext}`,
);

function parseArgs(argv) {
  const [flag, dir, ...extra] = argv.slice(2);
  if (flag !== "-p" || !dir || extra.length) {
    process.stderr.write("Usage: gen-golangci.mjs -p <output-dir>\n");
    process.exit(flag === "-h" || flag === "--help" ? 0 : 1);
  }
  return dir;
}

function readModulePath(root) {
  const file = path.join(root, "go.mod");
  const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const found = /^\s*module\s+["`]?([^\s"`]+)/m.exec(text)?.[1];
  if (!found) throw new Error(`${file}에서 module 경로를 찾을 수 없습니다`);
  return found;
}

// layers.yaml → depguard 규칙. depguard는 접두어로 비교하므로 어댑터는 `이름$`과 `이름/`로
// 나눠 적는다 (`store`가 `storefront`까지 막지 않게).
function depguardRules(module, { adapters, bannedInDomain }) {
  const groups = Object.entries(adapters).map(([name, aliases]) => [
    name,
    ...aliases,
  ]);
  const names = groups.flat();
  const files = (name) => `\${base-path}/internal/${name}**`;
  const deny = (targets, desc) =>
    targets.flatMap((name) =>
      ["$", "/"].map((end) => ({
        pkg: `${module}/internal/${name}${end}`,
        desc,
      })),
    );
  const rules = {
    domain: {
      "list-mode": "lax",
      files: [files(""), ...names.map((a) => `!${files(`${a}/`)}`)],
      deny: [
        ...deny(
          names,
          "도메인은 어댑터를 import할 수 없습니다 — 필요한 기능을 도메인에 인터페이스로 정의하고 구현은 cmd/에서 넘기세요",
        ),
        ...bannedInDomain.map((pkg) => ({
          pkg,
          desc: "도메인은 통신·저장소 패키지를 import할 수 없습니다 — internal/의 어댑터(docs/ARCHITECTURE.md)로 옮기세요",
        })),
      ],
    },
  };
  for (const group of groups) {
    rules[group[0]] = {
      "list-mode": "lax",
      files: group.map((a) => files(`${a}/`)),
      deny: deny(
        names.filter((a) => !group.includes(a)),
        "역할이 다른 어댑터는 import할 수 없습니다 — 도메인을 거치거나 cmd/에서 조립하세요",
      ),
    };
  }
  return YAML.stringify(rules, { lineWidth: 0, aliasDuplicateObjects: false })
    .trimEnd()
    .replace(/^/gm, " ".repeat(8));
}

function main() {
  let root;
  let module;
  try {
    const dir = parseArgs(process.argv);
    ensureGitRepo(dir);
    root = normalizePath(dir);
    module = readModulePath(root);
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n`);
    process.exit(1);
  }

  const source = (name) => fs.readFileSync(path.join(BASE_DIR, name), "utf8");
  writeIfChanged(
    path.join(root, ".kelo/golangci.yml"),
    source("golangci.yml").replace("{{DEPGUARD_RULES}}", () =>
      depguardRules(module, YAML.parse(source("layers.yaml"))),
    ),
  );
  writeIfChanged(
    path.join(root, ".kelo/lint.sh"),
    source("lint.sh")
      .replaceAll("{{GOLANGCI_VERSION}}", GOLANGCI_VERSION)
      .replaceAll("{{MODULE}}", module),
    0o755,
  );

  for (const name of PROJECT_CONFIGS) {
    const file = path.join(root, name);
    if (!fs.existsSync(file)) continue;
    process.stdout.write(
      `Preserved: ${file} (user-owned, untouched)\n` +
        `  Note:      .kelo/lint.sh는 kelo 규칙을 검사한 뒤 ${name}도 이어서 실행합니다.\n`,
    );
  }
}

main();
