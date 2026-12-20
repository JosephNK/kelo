import { defineConfig } from "eslint/config";

import { baseBoundaryElements } from "../boundaries/boundary-elements.mjs";
import { basePathAliasPattern } from "../settings/path-alias-pattern.mjs";
import { anchorPackagePatterns } from "./anchor-package-patterns.mjs";

const IO_MESSAGE =
  "External I/O belongs behind a Port — implement it in provider/ and inject the Port.";
const IO_GLOBALS = ["fetch", "XMLHttpRequest", "WebSocket", "EventSource"];
const TYPEORM = ["typeorm", "typeorm/*"];
/** 시험 코드는 fixture 읽기·임시 파일이 일반적이라 외부 I/O 금지에서 뺀다 (프레임워크 금지는 유지). */
const TEST_FILES = ["**/*.spec.ts", "**/*.test.ts"];

/** common-pure element 패턴(`src/common/constants/**`)에서 lint files glob을 파생 — 경로를 한 곳에서 관리. */
const COMMON_PURE_FILES = baseBoundaryElements
  .filter((element) => element.type === "common-pure")
  .flatMap((element) => [element.pattern].flat())
  .map((pattern) => `${pattern.replace(/\/\*\*$/, "")}/**/*.ts`);

/**
 * 외부 I/O 금지 규칙 (provider·strategy를 뺀 레이어 공통) — 전역 HTTP API(`fetch` 등)와
 * `globalThis.fetch` 우회, 금지 패키지의 동적 `import()`를 막는다.
 * 레이어 블록마다 같은 규칙을 한 번만 선언하므로 다른 블록과 덮어쓰지 않는다.
 */
function ioRules(layer, dynamicGroups) {
  return {
    "no-restricted-globals": [
      "error",
      ...IO_GLOBALS.map((name) => ({
        name,
        message: `${layer} must not call ${name}. ${IO_MESSAGE}`,
      })),
    ],
    "no-restricted-properties": [
      "error",
      {
        object: "globalThis",
        property: "fetch",
        message: `${layer} must not call fetch. ${IO_MESSAGE}`,
      },
    ],
    "local/no-restricted-dynamic-import": [
      "error",
      { groups: dynamicGroups.filter((g) => g.packages.length > 0) },
    ],
  };
}

/**
 * 레이어별 패키지 import 제한 생성기. 스택별 framework/infra 패키지를 받아
 * 각 레이어의 no-restricted-imports·외부 I/O 금지를 구성. 레이어별 제한은 인라인 주석 참조.
 * 레이어 간 import 관계는 boundaries 규칙(`baseBoundaryRules`)이 검사하므로 여기서는 다루지 않는다.
 * `infraBannedPackages`는 baseInfraBannedPackages + kelo.lint.json 추가분 — model/port/exception/service·common/constants·module common·controller·dto에 적용 (strategy·provider 제외).
 */
export function buildLayerRestrictions(
  frameworkBannedPackages,
  infraBannedPackages = [],
  pathAliasPattern = basePathAliasPattern,
) {
  // null/false 주입 시 path alias 검사 비활성 — patterns 배열에서 제외
  // (package.json.kelo-rules.pathAliasCheck=false 시 gen-eslint가 null을 주입)
  const aliasPart = pathAliasPattern ? [pathAliasPattern] : [];
  // service는 @nestjs/*를 아래 paths·패턴으로 따로 다룬다 (Injectable/Inject/OnEvent 예외)
  const serviceBannedPackages = frameworkBannedPackages.filter(
    (pkg) => !pkg.startsWith("@nestjs/"),
  );
  const frameworkMessage = (layer) =>
    `${layer} must not import frameworks or external libraries.`;
  /**
   * 레이어의 외부 I/O 금지 블록 — 정적 import(infraBannedPackages)·동적 import·fetch.
   * 레이어 블록의 `no-restricted-imports`(프레임워크 금지)와 규칙 키를 나눠 시험 파일만 따로 뺀다.
   * `allowTypeImports`: 타입 전용 import 허용 (controller — HTTP 어댑터라 node:http 등 타입은 정당).
   */
  const ioBlock = (
    files,
    layer,
    dynamicGroups,
    { allowTypeImports = false } = {},
  ) => ({
    files,
    ignores: TEST_FILES,
    rules: {
      ...(infraBannedPackages.length > 0
        ? {
            "@typescript-eslint/no-restricted-imports": [
              "error",
              {
                patterns: [
                  {
                    // 패키지 이름은 루트에 고정 — `http`가 `@/common/http/x` 같은 경로 조각에 걸리지 않게
                    group: anchorPackagePatterns(infraBannedPackages),
                    message: `${layer} must not import I/O libraries or Node I/O modules. ${IO_MESSAGE}`,
                    ...(allowTypeImports ? { allowTypeImports: true } : {}),
                  },
                ],
              },
            ],
          }
        : {}),
      ...ioRules(layer, dynamicGroups),
    },
  });

  return defineConfig(
    // ─── model/ : 순수 TS 유지 ──────────────────────────────────────────
    // 프레임워크/외부 라이브러리·외부 I/O 금지
    {
      files: ["src/modules/**/model/**/*.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              ...aliasPart,
              {
                group: frameworkBannedPackages,
                message: frameworkMessage("model/"),
              },
            ],
          },
        ],
      },
    },

    // ─── service/ : UseCase 레이어 ──────────────────────────────────────
    // NestJS DI 관련 심볼만 예외적으로 허용. 나머지 @nestjs/* 는 금지
    // (controller/HTTP 관심사가 service에 스며드는 것을 막기 위함)
    // ORM·HTTP·검증 라이브러리(frameworkBannedPackages의 나머지)와 외부 I/O도 금지 — Port 뒤로
    {
      files: ["src/modules/**/service/**/*.ts"],
      ignores: ["**/*.spec.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            // `paths`는 특정 패키지에서 허용 심볼만 화이트리스트할 때 사용
            paths: [
              {
                name: "@nestjs/common",
                allowImportNames: ["Injectable", "Inject"],
                message:
                  "service/ may only import Injectable and Inject from @nestjs/common.",
              },
              {
                name: "@nestjs/event-emitter",
                allowImportNames: ["OnEvent"],
                message:
                  "service/ may only import OnEvent from @nestjs/event-emitter.",
              },
            ],
            patterns: [
              ...aliasPart,
              {
                // @nestjs/* 전부 차단하되 위 paths의 두 패키지는 예외 (`!` prefix)
                group: [
                  "@nestjs/*",
                  "!@nestjs/common",
                  "!@nestjs/event-emitter",
                ],
                message:
                  "service/ must not import from @nestjs/* (except @nestjs/common and @nestjs/event-emitter).",
              },
              // typeorm·express·class-validator 등 — 외부 I/O·프레임워크 관심사는 Port 뒤(provider/controller)로
              ...(serviceBannedPackages.length > 0
                ? [
                    {
                      group: serviceBannedPackages,
                      message:
                        "service/ must not import frameworks or I/O libraries (ORM, HTTP, validation) — keep them behind a Port (provider/controller).",
                    },
                  ]
                : []),
            ],
          },
        ],
        // 동적 import는 @nestjs/*를 제외한 금지 목록만 (Injectable 등 이름 단위 예외를 표현할 수 없음)
      },
    },

    // ─── port/ : 인터페이스 ──────────────────────────────────────────────
    // Express 등 HTTP 프레임워크 타입·I/O 라이브러리 타입이 섞이면 포팅성이 깨지므로 금지
    {
      files: ["src/modules/**/port/**/*.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              ...aliasPart,
              {
                group: frameworkBannedPackages,
                message:
                  "port/ must not import frameworks — use domain types instead.",
              },
            ],
          },
        ],
        // Express.Multer.File 같은 global namespace 참조 차단
        // (import이 아닌 전역 타입이라 no-restricted-imports로는 못 잡음)
        "no-restricted-syntax": [
          "error",
          {
            selector: 'TSQualifiedName[left.name="Express"]',
            message:
              "port/ must not reference Express global namespace types (e.g., Express.Multer.File). Convert to a domain type (ImageInput, FileBlob, etc.).",
          },
        ],
      },
    },

    // ─── exception/ : 도메인 예외 ────────────────────────────────────────
    // HttpException 같은 Nest 타입에 의존하면 도메인 순수성이 깨진다 — model/port와 같은 프레임워크·외부 I/O 금지
    {
      files: ["src/modules/**/exception/**/*.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              ...aliasPart,
              {
                group: frameworkBannedPackages,
                message: "exception/ must not import frameworks.",
              },
            ],
          },
        ],
      },
    },

    // ─── src/common/constants (common-pure) : 모든 레이어가 쓰는 순수 sink ──
    // model과 같은 수준 — 프레임워크·외부 I/O 금지
    {
      files: COMMON_PURE_FILES,
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              ...aliasPart,
              {
                group: frameworkBannedPackages,
                message: frameworkMessage("common/constants/"),
              },
            ],
          },
        ],
      },
    },

    // ─── dto/ : 경계 타입 ───────────────────────────────────────────────
    // class-validator/class-transformer·@nestjs/swagger 사용 허용 (DTO는 직렬화 관심사)
    // ORM(typeorm)·외부 I/O는 금지
    {
      files: ["src/modules/**/dto/**/*.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              ...aliasPart,
              {
                group: TYPEORM,
                message:
                  "dto/ must not import typeorm — ORM entities belong in provider/.",
              },
            ],
          },
        ],
      },
    },

    // ─── common/ (모듈 내부 공용) ────────────────────────────────────────
    // Swagger 데코레이터 헬퍼 등이 들어오므로 @nestjs/*·class-validator·class-transformer는 허용.
    // typeorm·express·외부 I/O는 금지 — service가 common/을 통해 DB·HTTP에 닿는 우회로를 막는다
    {
      files: ["src/modules/**/common/**/*.ts"],
      ignores: ["**/*.spec.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              ...aliasPart,
              {
                group: [...TYPEORM, "express", "express/*"],
                message:
                  "module common/ must not import typeorm or express — DB access belongs in provider/, HTTP in controller/ (common/ must not become a service bypass).",
              },
            ],
          },
        ],
      },
    },

    // ─── controller/ : HTTP 어댑터 ──────────────────────────────────────
    // NestJS 데코레이터/가드/파이프·express 타입 자유 사용 — ORM(typeorm)·외부 I/O는 금지 (Port를 통해 service로)
    {
      files: ["src/modules/**/controller/**/*.ts"],
      ignores: ["**/*.spec.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              ...aliasPart,
              {
                group: TYPEORM,
                message:
                  "controller/ must not import typeorm — DB access belongs in provider/ behind a Port.",
              },
            ],
          },
        ],
      },
    },

    // ─── strategy/ : Inbound 어댑터 변종 (Passport/알고리즘) ─────────────
    // @nestjs/passport, passport-* 자유 사용 — path alias만 강제
    // 외부 I/O 금지는 적용하지 않는다 (Passport·JWKS 조회 등 외부 호출이 정당할 수 있음)
    {
      files: ["src/modules/**/strategy/**/*.ts"],
      ignores: ["**/*.spec.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [...aliasPart],
          },
        ],
      },
    },

    // ─── provider/ : Port 구현체 ────────────────────────────────────────
    // TypeORM/외부 SDK 자유 사용 — 구현 계층이므로 인프라 접근 허용
    {
      files: ["src/modules/**/provider/**/*.ts"],
      ignores: ["**/*.spec.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [...aliasPart],
          },
        ],
      },
    },

    // ─── 외부 I/O 금지 (provider·strategy 제외 레이어) ─────────────────────
    // 정적 import(infraBannedPackages)·동적 import·fetch. 시험 파일(*.spec.ts·*.test.ts)은 제외,
    // controller는 타입 전용 import 허용 (그 외 레이어는 I/O 라이브러리 타입도 계약을 오염시켜 금지)
    ioBlock(["src/modules/**/model/**/*.ts"], "model/", [
      {
        packages: frameworkBannedPackages,
        message: frameworkMessage("model/"),
      },
      { packages: infraBannedPackages, message: IO_MESSAGE },
    ]),
    ioBlock(["src/modules/**/service/**/*.ts"], "service/", [
      {
        packages: serviceBannedPackages,
        message:
          "Keep frameworks and I/O libraries behind a Port (provider/controller).",
      },
      { packages: infraBannedPackages, message: IO_MESSAGE },
    ]),
    ioBlock(["src/modules/**/port/**/*.ts"], "port/", [
      {
        packages: frameworkBannedPackages,
        message: "port/ must not import frameworks — use domain types instead.",
      },
      { packages: infraBannedPackages, message: IO_MESSAGE },
    ]),
    ioBlock(["src/modules/**/exception/**/*.ts"], "exception/", [
      {
        packages: frameworkBannedPackages,
        message: "exception/ must not import frameworks.",
      },
      { packages: infraBannedPackages, message: IO_MESSAGE },
    ]),
    ioBlock(COMMON_PURE_FILES, "common/constants/", [
      {
        packages: frameworkBannedPackages,
        message: frameworkMessage("common/constants/"),
      },
      { packages: infraBannedPackages, message: IO_MESSAGE },
    ]),
    ioBlock(["src/modules/**/dto/**/*.ts"], "dto/", [
      {
        packages: [...TYPEORM, ...infraBannedPackages],
        message: IO_MESSAGE,
      },
    ]),
    ioBlock(["src/modules/**/common/**/*.ts"], "module common/", [
      {
        packages: [...TYPEORM, "express", "express/*"],
        message: "DB access belongs in provider/, HTTP in controller/.",
      },
      { packages: infraBannedPackages, message: IO_MESSAGE },
    ]),
    ioBlock(
      ["src/modules/**/controller/**/*.ts"],
      "controller/",
      [
        {
          packages: [...TYPEORM, ...infraBannedPackages],
          message: IO_MESSAGE,
        },
      ],
      { allowTypeImports: true },
    ),
  );
}
