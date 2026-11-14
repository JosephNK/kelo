/**
 * HTTP 클라이언트 패키지 — `src/http/` 아래(repository·factory·generated client), Route Handler(`route.ts`), `src/proxy.ts` 밖에서 import 금지, 전역 `fetch` 호출도 함께 금지.
 * 데이터는 `src/http/<feature>/`의 repository·factory·hook을 통해 받고, `hook.ts`·`mapper.ts`도 HTTP를 직접 호출하지 않는다.
 */
export const baseHttpClientPackages = [
  "ky",
  "axios",
  "got",
  "node-fetch",
  "undici",
  "superagent",
];
