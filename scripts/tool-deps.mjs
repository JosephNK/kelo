#!/usr/bin/env node
// =============================================================================
// kelo 커맨드·에이전트가 쓰는 외부 도구가 사용자 PC에 있는지 확인하고 설치한다.
//
//   scope setup         /kelo:setup이 항상 확인 (context7 — /kelo:prd 기술 스펙 조사)
//   scope orchestration /kelo:setup이 orchestration 사용 시 확인 (verifier·security-auditor)
//   scope prd           /kelo:prd가 실행 전에 확인 (context7, last30days)
//
// Usage:
//   tool-deps.mjs [-p <dir>] [--scope <s,…>] [--json]   확인 (기본 scope: setup,orchestration)
//   tool-deps.mjs [-p <dir>] --install <id…>             설치 (id는 확인 결과의 id)
//
// implementer의 /simplify는 Claude Code 내장이라 확인 대상이 아니다.
// 새로 설치한 플러그인·스킬은 /reload-plugins 또는 새 세션부터 쓸 수 있다.
// =============================================================================

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const OCR_NPM = "@alibaba-group/open-code-review";
const SECURITY_AUDIT_REPO =
  "https://github.com/cloudflare/security-audit-skill";
const SECURITY_AUDIT_SKILL = "security-audit";
const PYTHON_CANDIDATES = ["python3.14", "python3.13", "python3.12", "python3"];
const DEFAULT_SCOPES = ["setup", "orchestration"];

const HELP = `Usage: tool-deps.mjs [-p <dir>] [--scope <setup|orchestration|prd>,...] [--json]
       tool-deps.mjs [-p <dir>] --install <id...>

Checks the external tools used by kelo commands and agents. --install installs
only the given ids.
`;

function defaultRun(cmd, args, { cwd } = {}) {
  const r = spawnSync(cmd, args, {
    cwd,
    encoding: "utf-8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return {
    status: r.error ? 127 : r.status,
    stdout: r.stdout ?? "",
    stderr: r.error ? String(r.error.message) : (r.stderr ?? ""),
  };
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function firstLine(text) {
  return text.trim().split("\n")[0];
}

// `claude plugin list --json`에서 이름(@ 앞)이 같은 플러그인을 찾는다.
function findPlugin(run, name) {
  const r = run("claude", ["plugin", "list", "--json"]);
  const list = r.status === 0 ? parseJson(r.stdout) : null;
  if (!Array.isArray(list))
    return { installed: null, detail: "claude plugin list 실패" };
  const hit = list.find((p) => String(p.id).split("@")[0] === name);
  if (!hit) return { installed: false };
  if (hit.enabled === false)
    return { installed: false, detail: `${hit.id} 비활성화됨` };
  return { installed: true, detail: hit.id };
}

// 마켓플레이스가 없으면 등록한 뒤 플러그인을 설치하는 단계.
function pluginInstallSteps(run, { marketplace, repo, plugin }) {
  const steps = [];
  if (repo) {
    const r = run("claude", ["plugin", "marketplace", "list", "--json"]);
    const markets = r.status === 0 ? parseJson(r.stdout) : null;
    if (!Array.isArray(markets) || !markets.some((m) => m.name === marketplace))
      steps.push(["claude", ["plugin", "marketplace", "add", repo]]);
  }
  steps.push(["claude", ["plugin", "install", plugin]]);
  return steps;
}

// `claude mcp list`의 `plugin:context7:` 줄로 인증 상태를 본다 (서버 상태 확인이라 수 초 걸린다).
function context7Auth(run) {
  const r = run("claude", ["mcp", "list"]);
  const line = r.stdout
    .split("\n")
    .find((l) => l.startsWith("plugin:context7:"));
  if (!line) return "unknown";
  if (/needs authentication/i.test(line)) return "needs-auth";
  if (/connected/i.test(line)) return "connected";
  return "unknown";
}

function findPython(run) {
  for (const bin of PYTHON_CANDIDATES) {
    const r = run(bin, ["--version"]);
    const m = /Python (\d+)\.(\d+)/.exec(r.stdout + r.stderr);
    if (r.status === 0 && m && (Number(m[1]) > 3 || Number(m[2]) >= 12))
      return `${bin} (${firstLine(r.stdout + r.stderr)})`;
  }
  return null;
}

export const DEPS = [
  {
    id: "context7-plugin",
    scopes: ["setup", "prd"],
    usedBy: "/kelo:prd",
    purpose: "라이브러리·프레임워크 최신 문서 조회 (기술 스펙 조사)",
    check({ run }) {
      const found = findPlugin(run, "context7");
      if (found.installed !== true) return found;
      const auth = context7Auth(run);
      return {
        ...found,
        auth,
        ...(auth === "needs-auth" && {
          action: "/mcp에서 plugin:context7:context7을 선택해 인증하세요",
        }),
      };
    },
    install({ run }) {
      return pluginInstallSteps(run, {
        plugin: "context7@anthropic-plugin-directory",
      });
    },
    after:
      "설치 후 /reload-plugins를 실행하고 /mcp에서 plugin:context7:context7을 인증하세요",
    manual: "claude plugin install context7@anthropic-plugin-directory",
  },
  {
    id: "last30days-plugin",
    scopes: ["prd"],
    usedBy: "/kelo:prd",
    purpose: "최근 30일 커뮤니티 반응 조사 (Reddit·HN·X·YouTube·GitHub 등)",
    check({ run }) {
      const found = findPlugin(run, "last30days");
      const python = findPython(run);
      return {
        ...found,
        python: python ?? "없음",
        ...(!python && {
          action:
            "Python 3.12 이상이 필요합니다 (예: brew install python@3.13 또는 uv python install 3.13)",
        }),
      };
    },
    install({ run }) {
      return pluginInstallSteps(run, {
        marketplace: "last30days-skill",
        repo: "mvanhorn/last30days-skill",
        plugin: "last30days@last30days-skill",
      });
    },
    after:
      "설치 후 /reload-plugins를 실행해야 같은 세션에서 /last30days를 쓸 수 있습니다",
    manual:
      "claude plugin marketplace add mvanhorn/last30days-skill && claude plugin install last30days@last30days-skill",
  },
  {
    id: "open-code-review-plugin",
    scopes: ["orchestration"],
    usedBy: "kelo:verifier",
    purpose: "OCR delegate 리뷰 (/open-code-review:delegate-review 스킬)",
    check({ run }) {
      return findPlugin(run, "open-code-review");
    },
    install({ run }) {
      return pluginInstallSteps(run, {
        marketplace: "open-code-review",
        repo: "alibaba/open-code-review",
        plugin: "open-code-review@open-code-review",
      });
    },
    after: "설치 후 /reload-plugins 또는 새 세션부터 적용됩니다",
    manual:
      "claude plugin marketplace add alibaba/open-code-review && claude plugin install open-code-review@open-code-review",
  },
  {
    id: "ocr-cli",
    scopes: ["orchestration"],
    usedBy: "kelo:verifier",
    purpose: "open-code-review 스킬이 호출하는 ocr CLI",
    check({ run }) {
      const r = run("ocr", ["--version"]);
      if (r.status === 127) return { installed: false };
      return {
        installed: r.status === 0,
        detail: firstLine(r.stdout || r.stderr),
      };
    },
    install() {
      return [["npm", ["install", "-g", OCR_NPM]]];
    },
    manual: `npm install -g ${OCR_NPM}`,
  },
  {
    id: "security-audit-skill",
    scopes: ["orchestration"],
    usedBy: "kelo:security-auditor",
    purpose: "보안 검증 방법론 (Cloudflare security-audit 스킬)",
    // 사용자 범위(~/.claude/skills) 또는 프로젝트 범위(<dir>/.claude/skills)에 있으면 설치된 것으로 본다.
    check({ home, projectDir }) {
      const found = [
        path.join(home, ".claude", "skills", SECURITY_AUDIT_SKILL),
        path.join(projectDir, ".claude", "skills", SECURITY_AUDIT_SKILL),
      ].find((d) => fs.existsSync(path.join(d, "SKILL.md")));
      return found ? { installed: true, detail: found } : { installed: false };
    },
    install({ home }) {
      return [
        ["@security-audit-skill", [path.join(home, ".claude", "skills")]],
      ];
    },
    after: "설치 후 /reload-plugins 또는 새 세션부터 적용됩니다",
    manual: `git clone --depth 1 ${SECURITY_AUDIT_REPO} <tmp> && cp -R <tmp>/skills/${SECURITY_AUDIT_SKILL} ~/.claude/skills/`,
  },
];

export function checkToolDeps({
  run = defaultRun,
  home = os.homedir(),
  projectDir = process.cwd(),
  scopes = DEFAULT_SCOPES,
  deps = DEPS,
} = {}) {
  return deps
    .filter((d) => d.scopes.some((s) => scopes.includes(s)))
    .map((d) => ({
      id: d.id,
      usedBy: d.usedBy,
      purpose: d.purpose,
      manual: d.manual,
      ...d.check({ run, home, projectDir }),
    }));
}

function installSecurityAuditSkill(skillsRoot, run) {
  const dest = path.join(skillsRoot, SECURITY_AUDIT_SKILL);
  if (fs.existsSync(dest))
    throw new Error(`${dest}가 이미 있습니다 — 덮어쓰지 않습니다`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kelo-security-audit-"));
  try {
    const clone = path.join(tmp, "repo");
    const r = run("git", [
      "clone",
      "--depth",
      "1",
      "--quiet",
      SECURITY_AUDIT_REPO,
      clone,
    ]);
    if (r.status !== 0) throw new Error(`git clone 실패: ${r.stderr.trim()}`);
    const src = path.join(clone, "skills", SECURITY_AUDIT_SKILL);
    if (!fs.existsSync(path.join(src, "SKILL.md")))
      throw new Error(
        `저장소에 skills/${SECURITY_AUDIT_SKILL}/SKILL.md가 없습니다`,
      );
    const sha = run("git", ["-C", clone, "rev-parse", "HEAD"]).stdout.trim();
    fs.mkdirSync(skillsRoot, { recursive: true });
    fs.cpSync(src, dest, { recursive: true });
    const license = path.join(clone, "LICENSE");
    if (fs.existsSync(license))
      fs.copyFileSync(license, path.join(dest, "LICENSE"));
    fs.writeFileSync(
      path.join(dest, ".source"),
      `source: ${SECURITY_AUDIT_REPO} @ ${sha || "unknown"} (installed by kelo tool-deps)\n`,
    );
    return dest;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

export function installToolDeps(
  ids,
  {
    run = defaultRun,
    home = os.homedir(),
    projectDir = process.cwd(),
    deps = DEPS,
    log = (msg) => process.stdout.write(`${msg}\n`),
  } = {},
) {
  const unknown = ids.filter((id) => !deps.some((d) => d.id === id));
  if (unknown.length) throw new Error(`알 수 없는 id: ${unknown.join(", ")}`);
  const results = [];
  for (const id of ids) {
    const dep = deps.find((d) => d.id === id);
    if (dep.check({ run, home, projectDir }).installed === true) {
      log(`  Skipped:   ${id} (이미 설치됨)`);
      results.push({ id, ok: true, skipped: true });
      continue;
    }
    try {
      for (const [cmd, args] of dep.install({ run, home, projectDir })) {
        if (cmd === "@security-audit-skill") {
          log(
            `  Installed: ${id} → ${installSecurityAuditSkill(args[0], run)}`,
          );
          continue;
        }
        log(`  Running:   ${cmd} ${args.join(" ")}`);
        const r = run(cmd, args);
        if (r.status !== 0)
          throw new Error(
            `'${cmd} ${args.join(" ")}' 실패 (${r.status}): ${r.stderr.trim()}`,
          );
      }
      if (dep.after) log(`  Next:      ${dep.after}`);
      results.push({ id, ok: true });
    } catch (err) {
      log(
        `  Failed:    ${id} — ${err.message}\n             수동 설치: ${dep.manual}`,
      );
      results.push({ id, ok: false, error: err.message });
    }
  }
  return results;
}

function main(argv) {
  const opts = {
    dir: process.cwd(),
    json: false,
    install: null,
    scopes: DEFAULT_SCOPES,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") {
      process.stdout.write(HELP);
      return 0;
    } else if (a === "-p") opts.dir = path.resolve(argv[++i] ?? "");
    else if (a === "--json") opts.json = true;
    else if (a === "--scope")
      opts.scopes = String(argv[++i] ?? "")
        .split(",")
        .filter(Boolean);
    else if (a === "--install") {
      opts.install = argv.slice(i + 1);
      break;
    } else {
      process.stderr.write(`알 수 없는 인자: ${a}\n${HELP}`);
      return 1;
    }
  }

  if (opts.install) {
    if (!opts.install.length) {
      process.stderr.write(`--install 뒤에 id가 필요합니다\n${HELP}`);
      return 1;
    }
    const results = installToolDeps(opts.install, { projectDir: opts.dir });
    return results.every((r) => r.ok) ? 0 : 1;
  }

  const status = checkToolDeps({ projectDir: opts.dir, scopes: opts.scopes });
  if (opts.json) {
    process.stdout.write(JSON.stringify(status, null, 2) + "\n");
    return 0;
  }
  for (const s of status) {
    const mark =
      s.installed === true
        ? "OK     "
        : s.installed === false
          ? "MISSING"
          : "UNKNOWN";
    const extra = [
      s.detail,
      s.auth && `auth: ${s.auth}`,
      s.python && `python: ${s.python}`,
    ]
      .filter(Boolean)
      .join(", ");
    process.stdout.write(
      `  ${mark} ${s.id} — ${s.usedBy}: ${s.purpose}${extra ? ` (${extra})` : ""}\n`,
    );
    if (s.action) process.stdout.write(`          → ${s.action}\n`);
  }
  return 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exitCode = main(process.argv);
}
