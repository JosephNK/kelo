/**
 * DB 드라이버·ORM 패키지 — `src/db/**`(드라이버 래퍼)와 `src/http/*` 아래 `repository.ts`·`factory.ts` 밖에서 import 금지 (동적 `import()` 포함).
 * page·UI·hook·mapper·Route Handler·`src/proxy.ts`가 DB에 직접 닿지 않게 하고, domain 금지 목록도 이 목록을 그대로 쓴다.
 */
export const baseDbPackages = [
  "mongodb",
  "mongoose",
  "pg",
  "mysql2",
  "redis",
  "ioredis",
  "typeorm",
  "knex",
  "sequelize",
  "prisma",
  "@prisma/client",
  "drizzle-orm",
];
