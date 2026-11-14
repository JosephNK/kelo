import { baseDbPackages } from "./db-packages.mjs";

/**
 * 도메인 레이어(`src/domain/**`)에서 import 금지 패키지 — 프레임워크·HTTP 클라이언트·DB 드라이버·Node 내장 I/O 모듈 (동적 `import()` 포함).
 * 데이터 접근은 domain-port → http-repository 경로로만 하고, 프로젝트별 추가 차단은 `kelo.lint.json`의 `domainBannedPackages`.
 */
export const baseDomainBannedPackages = [
  "react",
  "react/**",
  "react-dom",
  "react-dom/**",
  "next",
  "next/**",
  // React 런타임 결합 hook 라이브러리 — 사용 위치는 `src/http/<feature>/hook.ts` (http-hook 레이어).
  "@tanstack/**",
  // HTTP 클라이언트 — HTTP 호출은 http-repository에서.
  "ky",
  "axios",
  "got",
  "node-fetch",
  "undici",
  "superagent",
  // DB 드라이버/ORM — 도메인 서비스가 직접 DB를 만지면 순수성·테스트 용이성이 깨진다 (baseDbPackages 공유).
  ...baseDbPackages,
  // Node 내장 I/O 모듈 (crypto·path·url 등 순수 계산용은 허용)
  "fs",
  "node:fs",
  "http",
  "node:http",
  "https",
  "node:https",
  "http2",
  "node:http2",
  "net",
  "node:net",
  "tls",
  "node:tls",
  "dgram",
  "node:dgram",
  "dns",
  "node:dns",
  "child_process",
  "node:child_process",
  "worker_threads",
  "node:worker_threads",
  "cluster",
  "node:cluster",
];
