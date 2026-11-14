import path from "node:path";

/**
 * eslint-plugin-import / boundaries 공용 resolver 설정.
 * NodeNext의 `.js` 확장자 ESM import + `@/*` path alias 해석 위해 필수.
 * 미설정 시 local/no-unknown-dependencies 오발화·import/no-cycle silent fail.
 * 다운스트림은 `eslint-import-resolver-typescript`를 dev dep으로 설치해야 한다.
 */
export const baseImportResolverSettings = {
  "import/resolver": {
    typescript: { alwaysTryTypes: true, project: "./tsconfig.json" },
    node: { extensions: [".js", ".ts", ".tsx"] },
  },
};

/**
 * 소비 프로젝트 루트(`root`) 기준 resolver 설정 — tsconfig 경로를 절대 경로로 넣어 ESLint 실행 cwd와 무관하게 `@/*` alias를 푼다.
 * (`./tsconfig.json`은 cwd 기준이라 모노레포 루트·에디터에서 돌면 alias가 안 풀려 boundaries·import/no-cycle이 조용히 빠진다.)
 * `root`가 없으면(참조 문서 생성·단독 builder 호출) 상대 경로 기본값을 그대로 쓴다.
 */
export function importResolverSettings(root) {
  if (!root) return baseImportResolverSettings;
  const resolver = baseImportResolverSettings["import/resolver"];
  return {
    "import/resolver": {
      ...resolver,
      typescript: {
        ...resolver.typescript,
        project: path.join(root, "tsconfig.json"),
      },
    },
  };
}
