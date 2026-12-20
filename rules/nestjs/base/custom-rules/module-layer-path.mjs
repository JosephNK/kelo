// =============================================================================
// 모듈 레이어 경로 판정 — no-nested-layer-dir·enforce-file-suffix 공용
// -----------------------------------------------------------------------------
// `/src/modules/<domain|group/domain>/<layer>/<sub...>/<file>`에서 레이어와 그 아래
// 하위 폴더 목록을 돌려준다. 레이어 바로 아래만 보는 정규식은 두 단계 이상 깊은
// 경로(`strategy/a/b/x.ts`)를 놓치므로, 경로 깊이와 무관하게 첫 레이어 폴더를 기준으로 한다.
// =============================================================================

import { MODULE_LAYER_DIRS } from "../eslint-rules/settings/boundary-module-layers.mjs";

const PREFIX = "/src/modules/";

/** 레이어 폴더 안에 허용하는 하위 폴더 깊이 — 없으면 0 (직속 파일만). */
export const LAYER_SUBDIR_DEPTH = { strategy: 1 };

/**
 * @param {string | null} rooted `rootedPath()` 결과 (`/src/modules/...`)
 * @returns {{ layer: string, subdirs: string[], basename: string } | null}
 */
export function parseModuleLayerPath(rooted) {
  if (!rooted?.startsWith(PREFIX)) return null;
  const segments = rooted.slice(PREFIX.length).split("/");
  const basename = segments.pop() ?? "";
  // segments[0]은 domain(또는 group) — 레이어는 그 다음부터 찾는다
  const index = segments.findIndex(
    (segment, i) => i >= 1 && MODULE_LAYER_DIRS.includes(segment),
  );
  if (index === -1) return null;
  return {
    layer: segments[index],
    subdirs: segments.slice(index + 1),
    basename,
  };
}
