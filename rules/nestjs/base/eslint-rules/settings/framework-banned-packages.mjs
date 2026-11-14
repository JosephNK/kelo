/**
 * 순수 레이어(model/port/exception, `src/common/constants`)와 service에서 import 금지되는 프레임워크 패키지 — 테스트 용이성·이식성 위해 프레임워크 중립 유지.
 * service는 `@nestjs/*` 중 Injectable·Inject·OnEvent만 예외이고, TypeORM 타입(@Entity, Repository 등)은 provider/·infrastructure/에서만 사용.
 */
export const baseFrameworkBannedPackages = [
  "@nestjs/*",
  "class-validator",
  "class-transformer",
  "express",
  "express/*",
  "typeorm",
  "typeorm/*",
];
