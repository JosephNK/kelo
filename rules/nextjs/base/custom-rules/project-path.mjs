// =============================================================================
// 구조 검사 커스텀 규칙의 경로 판정 기준 — 소비 프로젝트 루트
// -----------------------------------------------------------------------------
// 절대 경로에서 `/src/`를 첫 매칭으로 찾으면 프로젝트 상위 경로에 `src`가 있을 때
// (`/home/u/src/myapp/src/...`) 엉뚱한 폴더를 프로젝트 src로 오판한다. 루트 기준
// 상대 경로로 판정한다. 루트는 factory가 넘기는 `boundaries/root-path` settings,
// 없으면 ESLint cwd.
//
// rules/nestjs/base/custom-rules/project-path.mjs 와
// rules/nextjs/base/custom-rules/project-path.mjs 는 동일 내용을 유지한다.
// =============================================================================

import path from "node:path";

/** 소비 프로젝트 루트 (절대 경로). */
export function projectRoot(context) {
  return context.settings?.["boundaries/root-path"] ?? context.cwd;
}

/**
 * 린트 대상 파일의 루트 기준 경로를 `/src/modules/...`처럼 `/`로 시작하는 posix 형태로 돌려준다.
 * 루트 밖 파일이면 null — 구조 규칙은 프로젝트 안 파일만 본다.
 */
export function rootedPath(context) {
  const filename = context.physicalFilename ?? context.filename ?? "";
  if (!filename) return null;
  const rel = path.relative(projectRoot(context), filename);
  if (
    !rel ||
    rel === ".." ||
    rel.startsWith(`..${path.sep}`) ||
    path.isAbsolute(rel)
  ) {
    return null;
  }
  return `/${rel.split(path.sep).join("/")}`;
}

/** `rootedPath` 형태의 경로 → 디스크 절대 경로. */
export function toAbsolute(context, rooted) {
  return path.join(projectRoot(context), rooted);
}
