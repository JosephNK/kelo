// =============================================================================
// Shared helpers for kelo gen-*.mjs scripts.
//
// Import from any gen-*.mjs:
//
//   import { normalizePath, ensureGitRepo } from './common.mjs';
//
// Provides:
//   normalizePath(p)              → returns absolute path (path must exist)
//   ensureGitRepo(p)              → throws if <p> is not a git repo root
//   ensureFlutterRoot(root, entry)→ throws unless <root>/<entry>/pubspec.yaml exists
//   setDep(dev, name, version)    → upsert a devDep and return a log line
//   pyReprStr(s)                  → Python `repr()`-style single-quoted string
//   patchLintStaged(ls, glob, cmd, token) → idempotent lint-staged entry upsert
// =============================================================================

import fs from "node:fs";
import path from "node:path";

export function normalizePath(p) {
  if (!p) throw new Error("normalizePath requires a path");
  if (!fs.existsSync(p)) {
    throw new Error(`path does not exist: ${p}`);
  }
  // Mirror bash `(cd "$p" && pwd)`: use the shell's logical cwd (PWD) so that
  // symlinked roots like macOS /tmp stay as /tmp instead of /private/tmp.
  const base = process.env.PWD || process.cwd();
  return path.isAbsolute(p) ? path.normalize(p) : path.resolve(base, p);
}

// Accept <p> as a valid project root if either:
//   (1) <p>/.git exists — single-project repo (file or directory; latter for
//       worktrees/submodules)
//   (2) <p>/package.json, pyproject.toml or go.mod exists AND .git exists in some ancestor — monorepo
//       workspace (e.g., apps/web/ inside a repo with .git at root)
//
// Original guardrail intent — rejecting random subdirs like `app/` that have
// no project metadata — is preserved: a subdir without package.json still fails.
export function ensureGitRepo(p = ".") {
  if (!fs.existsSync(p)) {
    throw new Error(`path does not exist: ${p}`);
  }

  // (1) Local .git → traditional single-project mode
  if (fs.existsSync(path.join(p, ".git"))) return;

  // (2) Monorepo workspace: own package.json / pyproject.toml / go.mod + .git in ancestor
  if (
    ["package.json", "pyproject.toml", "go.mod"].some((f) =>
      fs.existsSync(path.join(p, f)),
    )
  ) {
    let current = path.resolve(p);
    const root = path.parse(current).root;
    while (current !== root) {
      const parent = path.dirname(current);
      if (parent === current) break;
      if (fs.existsSync(path.join(parent, ".git"))) return;
      current = parent;
    }
  }

  const msg = [
    `${p} is not a git repository root (missing ${p}/.git)`,
    "Hint: pass -p <project-root> or cd into the project root first.",
    "      (monorepo workspaces are accepted if <p>/package.json, pyproject.toml or go.mod exists and .git is in an ancestor)",
  ].join("\n");
  throw new Error(msg);
}

// "^1.2.3" / "~1.2" / ">=1.2.3" / "1.2.3" → [1, 2, 3]. URL·workspace:·복합 범위 등은 null.
export function rangeFloor(range) {
  const m = /^\s*(?:\^|~|>=)?\s*v?(\d+)(?:\.(\d+))?(?:\.(\d+))?\s*$/.exec(
    String(range),
  );
  return m ? [m[1], m[2] ?? 0, m[3] ?? 0].map(Number) : null;
}

export function compareFloor(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

// Upsert `name` → `version` in a devDependencies-like object.
// 기존 범위의 하한이 `version` 이상이면 내리지 않고 유지한다 (프로젝트가 먼저 올린 버전 보존).
// 둘 중 하나라도 비교할 수 없는 값(Release URL 등)이면 `version`으로 교체한다.
// Returns a one-line log string describing what changed:
//   "  Added:     X -> 1.0.0"
//   "  Updated:   X 1.0.0 -> 2.0.0"
//   "  Kept:      X ^2.1.0 (>= 1.0.0)"
//   "  Unchanged: X (1.0.0)"
// The caller is responsible for sorting keys and writing the JSON back.
export function setDep(dev, name, version) {
  const old = dev[name];
  if (old === version) {
    return `  Unchanged: ${name} (${version})`;
  }
  const oldFloor = old ? rangeFloor(old) : null;
  const newFloor = rangeFloor(version);
  if (oldFloor && newFloor && compareFloor(oldFloor, newFloor) >= 0) {
    return `  Kept:      ${name} ${old} (>= ${version})`;
  }
  dev[name] = version;
  if (old) {
    return `  Updated:   ${name} ${old} -> ${version}`;
  }
  return `  Added:     ${name} -> ${version}`;
}

export function ensureFlutterRoot(root, entry) {
  if (!root) throw new Error("ensureFlutterRoot requires a project root");
  if (!entry) throw new Error("ensureFlutterRoot requires an entry dir");
  const pubspec = path.join(root, entry, "pubspec.yaml");
  if (!fs.existsSync(pubspec)) {
    const msg = [
      `${root} is not a Flutter project root (missing ${entry}/pubspec.yaml)`,
      "Hint: pass -p <project-root> (and -entry <dir> if different from 'app').",
    ].join("\n");
    throw new Error(msg);
  }
}

// Repr a JS string the way Python's `repr()` of a str does:
//   'x' -> "'x'",  with embedded ' escaped as \'.
// Used in log lines that want single-quoted JSON keys (e.g. lint-staged globs).
export function pyReprStr(s) {
  return `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

// Idempotently upsert a lint-staged glob → command entry.
// `detectToken` (e.g. "eslint", "stylelint") identifies an "already wired" command
// so re-runs report "Unchanged" instead of duplicating.
// Behavior:
//   - glob missing            → set to cmd                    ("Added")
//   - existing string + token → no-op                          ("Unchanged")
//   - existing string         → wrap into [existing, cmd]      ("Merged")
//   - existing array + token  → no-op                          ("Unchanged")
//   - existing array          → append cmd                     ("Appended")
//   - existing other type     → no-op                          ("Skipped")
// Returns a one-line log string describing what happened.
export function patchLintStaged(lintStaged, lintGlob, lintCmd, detectToken) {
  const existing = lintStaged[lintGlob];
  if (existing === undefined) {
    lintStaged[lintGlob] = lintCmd;
    return `  Added:     lint-staged[${pyReprStr(lintGlob)}]`;
  }
  if (typeof existing === "string") {
    if (existing.includes(detectToken)) {
      return `  Unchanged: lint-staged[${pyReprStr(lintGlob)}] (${detectToken} already wired)`;
    }
    lintStaged[lintGlob] = [existing, lintCmd];
    return `  Merged:    lint-staged[${pyReprStr(lintGlob)}] with existing command`;
  }
  if (Array.isArray(existing)) {
    if (
      existing.some(
        (cmd) => typeof cmd === "string" && cmd.includes(detectToken),
      )
    ) {
      return `  Unchanged: lint-staged[${pyReprStr(lintGlob)}] (${detectToken} already wired)`;
    }
    lintStaged[lintGlob] = [...existing, lintCmd];
    return `  Appended:  lint-staged[${pyReprStr(lintGlob)}]`;
  }
  return `  Skipped:   lint-staged[${pyReprStr(lintGlob)}] (unexpected type: ${typeof existing})`;
}

// ─── kelo npm config packages (npm registry distribution) ────────────────────
// eslint-config-kelo-{nextjs,nestjs} are published to the npm registry by
// deploy.mjs. Consumers pin the exact plugin version — sync/update-plugin-ref
// move it. (Before 1.0.0 consumers used GitHub Release tarball URLs; Dependabot
// dropped their lockfile integrity, so the spec is rewritten to the registry
// version on the next sync.)
export function keloPackageSpec(_name, version) {
  return version;
}

// ─── 모노레포 루트 pre-commit의 lint-staged 연결 ─────────────────────────────
// lint-staged는 저장소에 설정이 2개 이상일 때만 각 설정의 폴더에서 명령을 실행한다.
// 설정이 하나뿐이면 실행 위치(루트)에서 돌려, 워크스페이스에만 설치된
// kelo-lint-<fw>를 찾지 못한다(ENOENT). 그 경우 `--cwd <워크스페이스>`로 고정한다.
//   - 이미 `--cwd <rel>` 줄이 있음            → 그대로            ("unchanged")
//   - 인자 없는 lint-staged 줄 + 설정 2개 이상 → 그대로 (정상 동작) ("unchanged")
//   - 인자 없는 lint-staged 줄 + 설정 1개      → 그 줄에 --cwd 추가 ("replaced")
//   - 인자 없는 줄이 없음                      → --cwd 줄을 덧붙임  ("appended")
const BARE_LINT_STAGED_RE =
  /^(?![ \t]*#)([ \t]*(?:\S+[ \t]+)*lint-staged)[ \t]*$/m;

export function wireLintStagedHook(hook, rel, configCount) {
  const escaped = rel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const wired = new RegExp(
    `^(?![ \\t]*#).*lint-staged\\b.*--cwd[= ]["']?${escaped}["']?[ \\t]*$`,
    "m",
  );
  if (wired.test(hook)) return { hook, action: "unchanged" };
  if (BARE_LINT_STAGED_RE.test(hook)) {
    if (configCount >= 2) return { hook, action: "unchanged" };
    return {
      hook: hook.replace(BARE_LINT_STAGED_RE, `$1 --cwd ${rel}`),
      action: "replaced",
    };
  }
  const block = `\n# kelo: ${rel} lint-staged (gen-husky가 추가)\nnpx lint-staged --cwd ${rel}\n`;
  return { hook: hook.replace(/\n*$/, "\n") + block, action: "appended" };
}
