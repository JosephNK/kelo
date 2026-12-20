// =============================================================================
// Rule: no-nested-layer-dir
// -----------------------------------------------------------------------------
// 레이어 폴더 안 하위 폴더 제한. strategy/만 하위 폴더 한 단계(사이트·변형별 묶음)를
// 허용하고, 그 외 레이어(model/port/service/controller/provider/exception/dto/common)는
// 직속 파일만 허용한다 (flat-only). 깊이와 무관하게 판정한다 — 두 단계 이상도 거절.
//
// 위반 예:
//   src/modules/order/provider/entities/order.orm-entity.ts           ❌
//   src/modules/order/dto/request/v1/create-order.request.dto.ts      ❌
//   src/modules/scrape/strategy/ndmarket/api/x.strategy.ts            ❌ (두 단계)
//
// 정상 예:
//   src/modules/order/provider/order.orm-entity.ts                    ✅
//   src/modules/scrape/strategy/ndmarket/product.api-scraper.strategy.ts  ✅
//
// 제외 대상:
//   - *.spec.ts / *.test.ts / *.module.ts (테스트·DI 조립)
// =============================================================================

import {
  LAYER_SUBDIR_DEPTH,
  parseModuleLayerPath,
} from "./module-layer-path.mjs";
import { rootedPath } from "./project-path.mjs";

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow subdirectories inside layer folders (model/port/service/controller/provider/exception/dto/common); strategy/ allows one level",
    },
    messages: {
      nestedDir:
        '"{{ layer }}/{{ subdir }}/" subdirectory is not allowed. Move files directly into {{ layer }}/.',
      tooDeep:
        '"{{ layer }}/{{ subdir }}/" is too deep. {{ layer }}/ allows only one subfolder level ({{ layer }}/<folder>/<file>.ts).',
    },
    schema: [],
  },
  create(context) {
    return {
      Program(node) {
        const filename = context.filename ?? context.getFilename?.() ?? "";
        if (!filename) return;

        const basename = filename.split("/").pop() ?? "";
        if (
          basename.endsWith(".spec.ts") ||
          basename.endsWith(".test.ts") ||
          basename.endsWith(".module.ts")
        ) {
          return;
        }

        // 프로젝트 루트 기준 경로로 판정 (상위 경로의 src/modules 오판 방지)
        const parsed = parseModuleLayerPath(rootedPath(context));
        if (!parsed) return;

        const { layer, subdirs } = parsed;
        const allowed = LAYER_SUBDIR_DEPTH[layer] ?? 0;
        if (subdirs.length <= allowed) return;

        context.report({
          node,
          messageId: allowed > 0 ? "tooDeep" : "nestedDir",
          data: { layer, subdir: subdirs.join("/") },
        });
      },
    };
  },
};
