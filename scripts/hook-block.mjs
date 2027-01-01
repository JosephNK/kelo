// =============================================================================
// git hook 파일에 kelo가 관리하는 블록을 넣고 빼는 공용 함수.
//
// 블록은 `# kelo-<name>-start` ~ `# kelo-<name>-end` 줄로 표시한다. 프로젝트의 기존
// 내용은 보존하고, 프로젝트 hook의 exit/exec이 블록을 건너뛰지 못하게 맨 앞
// (shebang 뒤)에 둔다.
// =============================================================================

import fs from "node:fs";
import path from "node:path";
import process from "node:process";

export const HUSKY_DIR = ".husky";
export const GITHOOKS_DIR = ".githooks";

export const readIfExists = (file) =>
  fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";

// 반쯤 지워진 블록은 거부한다 — 끝을 추측하면 프로젝트 명령까지 지울 수 있다.
export function stripBlock(hook, name, file) {
  const start = `# kelo-${name}-start`;
  const end = `# kelo-${name}-end`;
  const block = new RegExp(
    `^${start}[^\\n]*\\n[\\s\\S]*?^${end}[^\\n]*(?:\\n|$)`,
    "m",
  );
  const stripped = hook.replace(block, "");
  if (stripped.includes(start) || stripped.includes(end)) {
    throw new Error(
      `${file}: kelo-${name} 블록이 손상되었습니다. ${start} ~ ${end} 구간을 지우고 다시 실행하세요.`,
    );
  }
  return stripped;
}

function insertBlock(hook, block) {
  const shebang = /^#![^\n]*(?:\n|$)/.exec(hook)?.[0] ?? "";
  const head = shebang && !shebang.endsWith("\n") ? `${shebang}\n` : shebang;
  return head + block + hook.slice(shebang.length);
}

/** `file`에 블록을 넣은 새 내용. `content`를 주면 파일 대신 그 내용에 넣는다. git이 직접 실행하는 .githooks의 새 파일에는 shebang을 붙인다. */
export function renderHook(file, name, block, content = readIfExists(file)) {
  const isGithooks = path.basename(path.dirname(file)) === GITHOOKS_DIR;
  const base = content || (isGithooks ? "#!/bin/sh\n" : "");
  return insertBlock(stripBlock(base, name, file), block);
}

export function writeIfChanged(file, after, mode) {
  const before = readIfExists(file);
  if (before === after) {
    process.stdout.write(`Unchanged: ${file}\n`);
  } else {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, after);
    process.stdout.write(`${before ? "Updated" : "Generated"}: ${file}\n`);
  }
  if (mode) fs.chmodSync(file, mode);
}

export function removeBlock(file, name) {
  const before = readIfExists(file);
  const after = stripBlock(before, name, file);
  if (before === after) {
    process.stdout.write(`Not found: ${file} (kelo-${name} block)\n`);
  } else if (after.replace(/^#![^\n]*/, "").trim() === "") {
    fs.rmSync(file);
    process.stdout.write(`Removed: ${file}\n`);
  } else {
    writeIfChanged(file, after);
  }
}
