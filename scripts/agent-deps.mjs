#!/usr/bin/env node
// =============================================================================
// 오케스트레이션 에이전트(kelo:implementer / verifier / security-auditor)가 쓰는
// 외부 도구가 사용자 PC에 있는지 확인하고, 사용자가 고른 것만 설치한다.
// /kelo:setup이 orchestration 사용 시 호출한다 — 설치는 사용자 확인 뒤에만.
//
// Usage:
//   agent-deps.mjs [-p <dir>] [--json]        확인 (기본)
//   agent-deps.mjs [-p <dir>] --install <id…> 설치 (id는 확인 결과의 id)
//
// implementer의 /simplify는 Claude Code 내장이라 확인 대상이 아니다.
// =============================================================================

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const OCR_MARKETPLACE = "open-code-review";
const OCR_MARKETPLACE_REPO = "alibaba/open-code-review";
const OCR_PLUGIN = "open-code-review@open-code-review";
const OCR_NPM = "@alibaba-group/open-code-review";
const SECURITY_AUDIT_REPO =
  "https://github.com/cloudflare/security-audit-skill";
const SECURITY_AUDIT_SKILL = "security-audit";

const HELP = `Usage: agent-deps.mjs [-p <dir>] [--json]
       agent-deps.mjs [-p <dir>] --install <id...>

Checks the external tools used by kelo:verifier / kelo:security-auditor
(open-code-review plugin, ocr CLI, security-audit skill). --install installs
only the given ids — run it only after the user agrees.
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

// 사용자 범위(~/.claude/skills) 또는 프로젝트 범위(<dir>/.claude/skills)에 있으면 설치된 것으로 본다.
function skillDirs(home, projectDir) {
  return [
    path.join(home, ".claude", "skills", SECURITY_AUDIT_SKILL),
    path.join(projectDir, ".claude", "skills", SECURITY_AUDIT_SKILL),
  ];
}

export const DEPS = [
  {
    id: "open-code-review-plugin",
    agent: "kelo:verifier",
    purpose: "OCR delegate 리뷰 (/open-code-review:delegate-review 스킬)",
    check({ run }) {
      const r = run("claude", ["plugin", "list", "--json"]);
      const list = r.status === 0 ? parseJson(r.stdout) : null;
      if (!Array.isArray(list))
        return { installed: null, detail: "claude plugin list 실패" };
      const hit = list.find(
        (p) => String(p.id).split("@")[0] === "open-code-review",
      );
      if (!hit) return { installed: false };
      return {
        installed: hit.enabled !== false,
        detail: hit.enabled === false ? `${hit.id} 비활성화됨` : hit.id,
      };
    },
    install({ run }) {
      const steps = [];
      const r = run("claude", ["plugin", "marketplace", "list", "--json"]);
      const markets = r.status === 0 ? parseJson(r.stdout) : null;
      if (
        !Array.isArray(markets) ||
        !markets.some((m) => m.name === OCR_MARKETPLACE)
      )
        steps.push([
          "claude",
          ["plugin", "marketplace", "add", OCR_MARKETPLACE_REPO],
        ]);
      steps.push(["claude", ["plugin", "install", OCR_PLUGIN]]);
      return steps;
    },
    manual: `claude plugin marketplace add ${OCR_MARKETPLACE_REPO} && claude plugin install ${OCR_PLUGIN}`,
  },
  {
    id: "ocr-cli",
    agent: "kelo:verifier",
    purpose: "open-code-review 스킬이 호출하는 ocr CLI",
    check({ run }) {
      const r = run("ocr", ["--version"]);
      if (r.status === 127) return { installed: false };
      return {
        installed: r.status === 0,
        detail: (r.stdout.trim() || r.stderr.trim()).split("\n")[0],
      };
    },
    install() {
      return [["npm", ["install", "-g", OCR_NPM]]];
    },
    manual: `npm install -g ${OCR_NPM}`,
  },
  {
    id: "security-audit-skill",
    agent: "kelo:security-auditor",
    purpose: "보안 검증 방법론 (Cloudflare security-audit 스킬)",
    check({ home, projectDir }) {
      const found = skillDirs(home, projectDir).find((d) =>
        fs.existsSync(path.join(d, "SKILL.md")),
      );
      return found ? { installed: true, detail: found } : { installed: false };
    },
    // 사용자 범위(~/.claude/skills)에 원본 저장소의 skills/security-audit를 복사한다.
    install({ home }) {
      return [
        ["@security-audit-skill", [path.join(home, ".claude", "skills")]],
      ];
    },
    manual: `git clone --depth 1 ${SECURITY_AUDIT_REPO} <tmp> && cp -R <tmp>/skills/${SECURITY_AUDIT_SKILL} ~/.claude/skills/`,
  },
];

export function checkAgentDeps({
  run = defaultRun,
  home = os.homedir(),
  projectDir = process.cwd(),
  deps = DEPS,
} = {}) {
  return deps.map((d) => ({
    id: d.id,
    agent: d.agent,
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
      `source: ${SECURITY_AUDIT_REPO} @ ${sha || "unknown"} (installed by kelo agent-deps)\n`,
    );
    return dest;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

export function installAgentDeps(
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
  const opts = { dir: process.cwd(), json: false, install: null };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") {
      process.stdout.write(HELP);
      return 0;
    } else if (a === "-p") opts.dir = path.resolve(argv[++i] ?? "");
    else if (a === "--json") opts.json = true;
    else if (a === "--install") opts.install = argv.slice(i + 1);
    else {
      process.stderr.write(`알 수 없는 인자: ${a}\n${HELP}`);
      return 1;
    }
    if (opts.install) break;
  }

  if (opts.install) {
    if (!opts.install.length) {
      process.stderr.write(`--install 뒤에 id가 필요합니다\n${HELP}`);
      return 1;
    }
    const results = installAgentDeps(opts.install, { projectDir: opts.dir });
    if (results.some((r) => r.ok && !r.skipped))
      process.stdout.write(
        "새 플러그인·스킬은 /reload-plugins 또는 새 세션부터 적용됩니다.\n",
      );
    return results.every((r) => r.ok) ? 0 : 1;
  }

  const status = checkAgentDeps({ projectDir: opts.dir });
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
    process.stdout.write(
      `  ${mark} ${s.id} — ${s.agent}: ${s.purpose}${s.detail ? ` (${s.detail})` : ""}\n`,
    );
  }
  return 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exitCode = main(process.argv);
}
