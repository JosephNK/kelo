// 위반 fixture — test/lint-fixtures.test.mjs가 example 프로젝트에서 실제 ESLint(lintText)로 검사한다.
// path는 가상 경로(디스크에 쓰지 않음), import 대상은 example에 실제로 있는 파일.
// expect: 관련 규칙(RELEVANT_RULE)의 보고 목록 — 순서 무관, 같은 규칙 여러 건은 반복, warn은 `@warn`. 빈 배열 = 통과 기대.

const BD = "boundaries/dependencies";
const IMP = "no-restricted-imports";
const TIMP = "@typescript-eslint/no-restricted-imports"; // NestJS 외부 I/O 정적 import 금지
const GLB = "no-restricted-globals";
const PROP = "no-restricted-properties";
const SYN = "no-restricted-syntax";
const DYN = "local/no-restricted-dynamic-import";
const UNKNOWN_FILE = "local/no-unknown-files";
const UNKNOWN_DEP = "local/no-unknown-dependencies";
const REQUIRE = "@typescript-eslint/no-require-imports";

export const RELEVANT_RULE =
  /^(boundaries\/|no-restricted-|local\/no-unknown-(files|dependencies)$|local\/no-restricted-dynamic-import$|local\/(enforce-file-suffix|no-nested-layer-dir|no-nested-feature-dir)$|@typescript-eslint\/(no-require-imports|no-restricted-imports)$|import\/no-cycle$)/;

const ORDER = "src/modules/order";

export const nestjsFixtures = [
  // ─── 레이어 방향 ───────────────────────────────────────────────────────
  {
    name: "service → controller 차단",
    path: `${ORDER}/service/fx.service.ts`,
    code: "import type { OrderController } from '@/modules/order/controller/order.controller';\nexport type X = OrderController;\n",
    expect: [BD],
  },
  {
    name: "service → provider 차단",
    path: `${ORDER}/service/fx.service.ts`,
    code: "import { OrderRepositoryAdapter } from '@/modules/order/provider/order-repository.adapter';\nexport const x = OrderRepositoryAdapter;\n",
    expect: [BD],
  },
  {
    name: "controller → service 차단",
    path: `${ORDER}/controller/fx.controller.ts`,
    code: "import { OrderService } from '@/modules/order/service/order.service';\nexport const x = OrderService;\n",
    expect: [BD],
  },
  {
    name: "model → dto 차단",
    path: `${ORDER}/model/fx.entity.ts`,
    code: "import type { OrderDataResponseDto } from '@/modules/order/dto/order.response.dto';\nexport type X = OrderDataResponseDto;\n",
    expect: [BD],
  },
  {
    name: "controller → port 허용",
    path: `${ORDER}/controller/fx.controller.ts`,
    code: "import type { OrderCommandPort } from '@/modules/order/port/order-command.port';\nexport type X = OrderCommandPort;\n",
    expect: [],
  },
  // ─── 모듈 격리 ─────────────────────────────────────────────────────────
  {
    name: "다른 모듈 service 차단",
    path: `${ORDER}/service/fx.service.ts`,
    code: "import { UserService } from '@/modules/user/service/user.service';\nexport const x = UserService;\n",
    expect: [BD],
  },
  {
    name: "다른 모듈 exception 차단 (service)",
    path: `${ORDER}/service/fx.service.ts`,
    code: "import { UserNotFoundError } from '@/modules/user/exception/user-not-found.error';\nexport const x = UserNotFoundError;\n",
    expect: [BD],
  },
  {
    name: "다른 모듈 dto 차단 (controller)",
    path: `${ORDER}/controller/fx.controller.ts`,
    code: "import { UserDataResponseDto } from '@/modules/user/dto/user.response.dto';\nexport const x = UserDataResponseDto;\n",
    expect: [BD],
  },
  {
    name: "다른 모듈 model·port 허용",
    path: `${ORDER}/service/fx.service.ts`,
    code: "import type { User } from '@/modules/user/model/user.entity';\nimport type { UserQueryPort } from '@/modules/user/port/user-query.port';\nexport type X = User | UserQueryPort;\n",
    expect: [],
  },
  {
    name: "<group>/<domain>: 같은 모듈 model 허용",
    path: "src/modules/commerce/cart/service/fx.service.ts",
    code: "import type { Cart } from '@/modules/commerce/cart/model/cart.entity';\nexport type X = Cart;\n",
    expect: [],
  },
  {
    name: "<group>/<domain>: 다른 모듈 service 차단",
    path: "src/modules/commerce/cart/service/fx.service.ts",
    code: "import { OrderService } from '@/modules/order/service/order.service';\nexport const x = OrderService;\n",
    expect: [BD],
  },
  {
    name: "provider → 같은 모듈 exception 허용",
    path: `${ORDER}/provider/fx.adapter.ts`,
    code: "import { BuyerNotFoundError } from '@/modules/order/exception/buyer-not-found.error';\nexport const x = BuyerNotFoundError;\n",
    expect: [],
  },
  {
    name: "provider → 다른 모듈 exception 차단",
    path: `${ORDER}/provider/fx.adapter.ts`,
    code: "import { UserNotFoundError } from '@/modules/user/exception/user-not-found.error';\nexport const x = UserNotFoundError;\n",
    expect: [BD],
  },
  {
    name: "common → infrastructure-shared 허용",
    path: "src/common/guards/fx.guard.ts",
    code: "import { formatLogLine } from '@/infrastructure/logger/log-format';\nexport const x = formatLogLine;\n",
    expect: [],
  },
  {
    name: "common → infrastructure 차단",
    path: "src/common/guards/fx.guard.ts",
    code: "import { loadDatabaseConfig } from '@/infrastructure/database/database.config';\nexport const x = loadDatabaseConfig;\n",
    expect: [BD],
  },
  // ─── 우회 ──────────────────────────────────────────────────────────────
  {
    name: "재수출로 controller 우회 차단",
    path: `${ORDER}/service/fx.service.ts`,
    code: "export { OrderController } from '@/modules/order/controller/order.controller';\n",
    expect: [BD],
  },
  {
    name: "동적 import로 controller 우회 차단",
    path: `${ORDER}/service/fx.service.ts`,
    code: "export const load = async (): Promise<unknown> =>\n  import('@/modules/order/controller/order.controller');\n",
    expect: [BD],
  },
  {
    name: "require로 controller·axios 우회 차단",
    path: `${ORDER}/service/fx.service.ts`,
    code: "const c = require('@/modules/order/controller/order.controller');\nconst a = require('axios');\nexport const x = [c, a];\n",
    expect: [BD, REQUIRE, REQUIRE],
  },
  {
    name: "동적 import로 금지 패키지 우회 차단 (service)",
    path: `${ORDER}/service/fx.service.ts`,
    code: "export const load = async (): Promise<unknown> => [\n  await import('typeorm'),\n  await import('axios'),\n];\n",
    expect: [DYN, DYN],
  },
  // ─── 패키지 금지 ───────────────────────────────────────────────────────
  {
    name: "service: typeorm·axios·node:fs 차단",
    path: `${ORDER}/service/fx.service.ts`,
    code: "import axios from 'axios';\nimport { readFileSync } from 'node:fs';\nimport { Repository } from 'typeorm';\nexport const x = [axios, readFileSync, Repository];\n",
    expect: [TIMP, TIMP, IMP],
  },
  {
    name: "model: axios·node:fs·fetch·동적 import 차단",
    path: `${ORDER}/model/fx.entity.ts`,
    code: "import axios from 'axios';\nimport { readFileSync } from 'node:fs';\nexport const x = [axios, readFileSync, fetch];\nexport const load = (): Promise<unknown> => import('ioredis');\n",
    expect: [TIMP, TIMP, GLB, DYN],
  },
  {
    name: "port: I/O 라이브러리 type import 차단",
    path: `${ORDER}/port/fx.port.ts`,
    code: "import type { AxiosResponse } from 'axios';\nexport interface FxPort {\n  get(): Promise<AxiosResponse>;\n}\n",
    expect: [TIMP],
  },
  {
    name: "exception: class-validator·fs/promises 차단",
    path: `${ORDER}/exception/fx.error.ts`,
    code: "import { IsString } from 'class-validator';\nimport { readFile } from 'fs/promises';\nexport const x = [IsString, readFile];\n",
    expect: [IMP, TIMP],
  },
  {
    name: "module common: typeorm 차단, @nestjs/swagger·class-validator 허용",
    path: `${ORDER}/common/fx.ts`,
    code: "import { ApiProperty } from '@nestjs/swagger';\nimport { IsString } from 'class-validator';\nimport { Repository } from 'typeorm';\nexport const x = [ApiProperty, IsString, Repository];\n",
    expect: [IMP],
  },
  {
    name: "service: 전역 fetch·globalThis.fetch 차단",
    path: `${ORDER}/service/fx.service.ts`,
    code: "export const run = async (): Promise<unknown> => [\n  await fetch('https://x'),\n  await globalThis.fetch('https://x'),\n];\n",
    expect: [GLB, PROP],
  },
  // ─── 허용 ──────────────────────────────────────────────────────────────
  {
    name: "service: node:crypto·Injectable 허용",
    path: `${ORDER}/service/fx.service.ts`,
    code: "import { createHash } from 'node:crypto';\n\nimport { Injectable } from '@nestjs/common';\n\n@Injectable()\nexport class FxService {\n  readonly hash = createHash;\n}\n",
    expect: [],
  },
  {
    name: "provider: typeorm·axios·fetch 허용",
    path: `${ORDER}/provider/fx.adapter.ts`,
    code: "import axios from 'axios';\nimport { Repository } from 'typeorm';\nexport const x = [axios, Repository];\nexport const run = (): Promise<Response> => fetch('https://x');\n",
    expect: [],
  },
  {
    name: "strategy: 외부 호출 허용 (I/O 금지 대상 아님)",
    path: `${ORDER}/strategy/fx.strategy.ts`,
    code: "import axios from 'axios';\nexport const x = axios;\nexport const run = (): Promise<Response> => fetch('https://x');\n",
    expect: [],
  },
  // ─── 19: 남은 I/O 우회로 ───────────────────────────────────────────────
  {
    name: "module common: axios·pg·fetch 차단",
    path: `${ORDER}/common/fx.ts`,
    code: "import axios from 'axios';\nimport { Pool } from 'pg';\nexport const x = [axios, Pool, fetch];\n",
    expect: [TIMP, TIMP, GLB],
  },
  {
    name: "module common: 동적 import 차단",
    path: `${ORDER}/common/fx.ts`,
    code: "export const load = (): Promise<unknown> => import('axios');\n",
    expect: [DYN],
  },
  {
    name: "common-pure(constants): axios·@nestjs/common·fetch·동적 import 차단",
    path: "src/common/constants/fx.ts",
    code: "import { Injectable } from '@nestjs/common';\nimport axios from 'axios';\nexport const x = [Injectable, axios, fetch];\nexport const load = (): Promise<unknown> => import('pg');\n",
    expect: [IMP, TIMP, GLB, DYN],
  },
  {
    name: "controller: typeorm·axios·fetch 차단",
    path: `${ORDER}/controller/fx.controller.ts`,
    code: "import axios from 'axios';\nimport { Repository } from 'typeorm';\nexport const x = [axios, Repository];\nexport const run = (): Promise<Response> => fetch('https://x');\n",
    expect: [TIMP, IMP, GLB],
  },
  {
    name: "controller: express·@nestjs/common·class-validator 허용",
    path: `${ORDER}/controller/fx.controller.ts`,
    code: "import { Controller } from '@nestjs/common';\nimport { IsString } from 'class-validator';\nimport type { Request } from 'express';\nexport const x = [Controller, IsString];\nexport type R = Request;\n",
    expect: [],
  },
  {
    name: "dto: typeorm·axios·globalThis.fetch 차단",
    path: `${ORDER}/dto/fx.request.dto.ts`,
    code: "import axios from 'axios';\nimport { Column } from 'typeorm';\nexport const x = [axios, Column, globalThis.fetch];\n",
    expect: [TIMP, IMP, PROP],
  },
  // ─── 외부 I/O 금지 예외: 시험 파일·controller 타입 import ─────────────────
  {
    name: "model 시험 파일: node:fs·node:path·동적 import·fetch 허용",
    path: `${ORDER}/model/fx.parser.spec.ts`,
    code: "import { readFileSync } from 'node:fs';\nimport { join } from 'node:path';\nexport const x = [readFileSync, join];\nexport const load = (): Promise<unknown> => import('node:fs/promises');\nexport const run = (): Promise<Response> => fetch('https://x');\n",
    expect: [],
  },
  {
    name: "model *.test.ts: node:fs 허용",
    path: `${ORDER}/model/fx.test.ts`,
    code: "import { readFileSync } from 'node:fs';\nexport const x = readFileSync;\n",
    expect: [],
  },
  {
    name: "model 시험 파일도 프레임워크 금지는 유지",
    path: `${ORDER}/model/fx.parser.spec.ts`,
    code: "import { Injectable } from '@nestjs/common';\nexport const x = Injectable;\n",
    expect: [IMP],
  },
  {
    name: "model 일반 파일: node:fs·node:net 런타임 import 차단",
    path: `${ORDER}/model/fx.parser.ts`,
    code: "import { readFileSync } from 'node:fs';\nimport { isIP } from 'node:net';\nexport const x = [readFileSync, isIP];\n",
    expect: [TIMP, TIMP],
  },
  {
    name: "controller: node:http import type·인라인 type 허용",
    path: `${ORDER}/controller/fx.controller.ts`,
    code: "import type { ServerResponse } from 'node:http';\nimport { type IncomingMessage } from 'node:http';\nexport type X = ServerResponse | IncomingMessage;\n",
    expect: [],
  },
  {
    name: "controller: node:http 런타임 import 차단 (type과 섞인 import도 런타임)",
    path: `${ORDER}/controller/fx.controller.ts`,
    code: "import { STATUS_CODES, type ServerResponse } from 'node:http';\nexport const x = STATUS_CODES;\nexport type X = ServerResponse;\n",
    expect: [TIMP],
  },
  {
    name: "service: node:http import type 차단 (controller 외 레이어는 타입도 금지)",
    path: `${ORDER}/service/fx.service.ts`,
    code: "import type { ServerResponse } from 'node:http';\nexport type X = ServerResponse;\n",
    expect: [TIMP],
  },
  // ─── 구조 커스텀 규칙 (프로젝트 루트 기준 판정) ─────────────────────────
  {
    name: "service/ 파일명 suffix 강제",
    path: `${ORDER}/service/fx-helper.ts`,
    code: "export const x = 1;\n",
    expect: ["local/enforce-file-suffix"],
  },
  {
    name: "레이어 폴더 안 하위 폴더 금지",
    path: `${ORDER}/service/sub/fx.service.ts`,
    code: "export const x = 1;\n",
    expect: ["local/no-nested-layer-dir"],
  },
  {
    name: "레이어 폴더 안 두 단계 하위 폴더 금지",
    path: `${ORDER}/service/a/b/fx.service.ts`,
    code: "export const x = 1;\n",
    expect: ["local/no-nested-layer-dir"],
  },
  {
    name: "strategy/<folder>/ 한 단계 허용 + port import 허용",
    path: `${ORDER}/strategy/fx-site/fx.api-scraper.strategy.ts`,
    code: "import type { OrderCommandPort } from '@/modules/order/port/order-command.port';\nexport type X = OrderCommandPort;\n",
    expect: [],
  },
  {
    name: "strategy/<folder>/ 파일도 strategy 경계 적용 (service 차단)",
    path: `${ORDER}/strategy/fx-site/fx.strategy.ts`,
    code: "import { OrderService } from '@/modules/order/service/order.service';\nexport const x = OrderService;\n",
    expect: [BD],
  },
  {
    name: "strategy/<folder>/ 파일명 suffix 강제",
    path: `${ORDER}/strategy/fx-site/fx-helper.ts`,
    code: "export const x = 1;\n",
    expect: ["local/enforce-file-suffix"],
  },
  {
    name: "strategy 두 단계 하위 폴더 금지",
    path: `${ORDER}/strategy/fx-site/api/fx.strategy.ts`,
    code: "export const x = 1;\n",
    expect: ["local/no-nested-layer-dir"],
  },
  // ─── 미분류 ────────────────────────────────────────────────────────────
  {
    name: "미분류 파일",
    path: "src/misc/fx.ts",
    code: "export const x = 1;\n",
    expect: [UNKNOWN_FILE],
  },
  {
    name: "미분류 대상 import",
    path: `${ORDER}/service/fx.service.ts`,
    code: "import pkg from '@/../package.json';\nexport const x = pkg;\n",
    expect: [UNKNOWN_DEP],
  },
];

const PAGE = "src/app/[locale]/fx/page.tsx";
const PAGE_COMPONENT = "src/app/[locale]/fx/_components/fx-view.tsx";
const SHARED_UI = "src/components/fx/fx-card.tsx";

export const nextjsFixtures = [
  // ─── feature 격리·factory 경유 ─────────────────────────────────────────
  {
    name: "repository → 다른 feature mapper 차단, 다른 feature model 허용",
    path: "src/http/fxa/repository.ts",
    code: 'import type { User } from "@/domain/user/model";\nimport { toUser } from "@/http/user/mapper";\nexport const x = (u: User) => [u, toUser];\n',
    expect: [BD],
  },
  {
    name: "page → domain service·hook·repository 차단",
    path: PAGE,
    code: 'import { makeUserService } from "@/domain/user/service";\nimport { useUser } from "@/http/user/hook";\nimport { UserRepository } from "@/http/user/repository";\nexport const x = [makeUserService, useUser, UserRepository];\n',
    expect: [BD, BD, BD],
  },
  {
    name: "page → factory 허용",
    path: PAGE,
    code: 'import { createUserService } from "@/http/user/factory";\nexport default async function Page() {\n  const user = await createUserService().getUser("1");\n  return <div>{user?.email}</div>;\n}\n',
    expect: [],
  },
  {
    name: "page-component → hook 허용, factory 차단",
    path: PAGE_COMPONENT,
    code: 'import { createUserService } from "@/http/user/factory";\nimport { useUser } from "@/http/user/hook";\nexport const x = [createUserService, useUser];\n',
    expect: [BD],
  },
  // ─── domain 순수성 ─────────────────────────────────────────────────────
  {
    name: "domain: ky·navigator·globalThis.fetch·동적 import 차단",
    path: "src/domain/fxa/service.ts",
    code: 'import ky from "ky";\nexport const run = async () => [\n  ky,\n  navigator.language,\n  await globalThis.fetch("x"),\n  await import("axios"),\n];\n',
    expect: [IMP, GLB, PROP, DYN],
  },
  {
    name: "domain → shared-type·lib-shared 차단",
    path: "src/domain/fxa/model.ts",
    code: 'import type { Dictionary } from "@/lib/types/dictionary";\nimport type { cn } from "@/lib/utils/cn";\nexport type X = Dictionary | typeof cn;\n',
    expect: [BD, BD],
  },
  // ─── HTTP 호출 위치 ────────────────────────────────────────────────────
  {
    name: "shared-ui: ky·fetch 차단",
    path: SHARED_UI,
    code: 'import ky from "ky";\nexport const FxCard = () => <div onClick={() => void fetch("/x")}>{String(ky)}</div>;\n',
    expect: [IMP, GLB],
  },
  {
    name: "page-component: window.fetch 차단",
    path: PAGE_COMPONENT,
    code: 'export const FxView = () => <div onClick={() => void window.fetch("/x")} />;\n',
    expect: [PROP],
  },
  {
    name: "route.ts: ky·fetch 허용",
    path: "src/app/api/fx/route.ts",
    code: 'import ky from "ky";\nexport async function GET(): Promise<Response> {\n  await ky.get("https://x");\n  return fetch("https://x");\n}\n',
    expect: [],
  },
  {
    name: "repository: ky·fetch 허용",
    path: "src/http/fxa/repository.ts",
    code: 'import ky from "ky";\nexport const run = () => fetch("/x").then(() => ky);\n',
    expect: [],
  },
  {
    name: "hook: ky 차단",
    path: "src/http/fxa/hook.ts",
    code: 'import ky from "ky";\nexport const useFx = () => ky;\n',
    expect: [IMP],
  },
  {
    name: "mapper: fetch 차단",
    path: "src/http/fxa/mapper.ts",
    code: 'export const toFx = () => fetch("/x");\n',
    expect: [GLB],
  },
  // ─── 금지 구문 ─────────────────────────────────────────────────────────
  {
    name: 'shared-ui: React.FC·component="a"는 warn',
    path: SHARED_UI,
    code: 'import type React from "react";\nexport const A: React.FC = () => <div component="a" />;\n',
    expect: [`${SYN}@warn`, `${SYN}@warn`],
  },
  {
    name: 'page: React.FC·component="a"·Hook 호출은 error',
    path: PAGE,
    code: 'import type React from "react";\nimport { useState } from "react";\nexport const A: React.FC = () => <div component="a" />;\nexport default function Page() {\n  const [s] = useState(0);\n  return <div>{s}</div>;\n}\n',
    expect: [SYN, SYN, SYN],
  },
  {
    name: "react의 FC 직접 import는 warn",
    path: SHARED_UI,
    code: 'import type { FC } from "react";\nexport const A: FC = () => null;\n',
    expect: [`${SYN}@warn`],
  },
  // ─── 공용 레이어 ───────────────────────────────────────────────────────
  {
    name: "http mapper → shared-type·lib-shared·http-barrel 허용",
    path: "src/http/fxa/mapper.ts",
    code: 'import type { UserDto } from "@/http/_generated";\nimport type { Dictionary } from "@/lib/types/dictionary";\nimport { cn } from "@/lib/utils/cn";\nexport const x = (d: Dictionary, u: UserDto) => [d, u, cn];\n',
    expect: [],
  },
  {
    name: "hook → http-barrel 차단",
    path: "src/http/fxa/hook.ts",
    code: 'import type { UserDto } from "@/http/_generated";\nexport type X = UserDto;\n',
    expect: [BD],
  },
  {
    name: "shared-ui → lib-shared 허용, domain-error 차단",
    path: SHARED_UI,
    code: 'import { UserNotFoundError } from "@/domain/user/errors";\nimport { cn } from "@/lib/utils/cn";\nexport const x = [UserNotFoundError, cn];\n',
    expect: [BD],
  },
  {
    name: "page → domain-error 허용 (여러 feature)",
    path: PAGE,
    code: 'import { UserNotFoundError } from "@/domain/user/errors";\nexport const x = UserNotFoundError;\n',
    expect: [],
  },
  // ─── 상대 경로·미분류 ──────────────────────────────────────────────────
  {
    name: "상위 상대 경로 차단",
    path: "src/http/fxa/repository.ts",
    code: 'import type { User } from "../../domain/user/model";\nexport type X = User;\n',
    expect: [IMP],
  },
  {
    name: "같은 폴더 상대 경로 허용",
    path: "src/http/user/repository.ts",
    code: 'import { toUser } from "./mapper";\nexport const x = toUser;\n',
    expect: [],
  },
  {
    name: "미분류 파일",
    path: "src/lib/fx.ts",
    code: "export const x = 1;\n",
    expect: [UNKNOWN_FILE],
  },
  {
    name: "미분류 대상 import",
    path: PAGE,
    code: 'import pkg from "@/../package.json";\nexport const x = pkg;\n',
    expect: [UNKNOWN_DEP],
  },
  // ─── 19: DB 패키지는 db·repository·factory에서만 ───────────────────────
  {
    name: "page: pg·mongodb 차단",
    path: PAGE,
    code: 'import { MongoClient } from "mongodb";\nimport { Pool } from "pg";\nexport const x = [MongoClient, Pool];\n',
    expect: [IMP, IMP],
  },
  {
    name: "shared-ui: mongoose 차단",
    path: SHARED_UI,
    code: 'import mongoose from "mongoose";\nexport const x = mongoose;\n',
    expect: [IMP],
  },
  {
    name: "hook: pg 차단",
    path: "src/http/fxa/hook.ts",
    code: 'import { Pool } from "pg";\nexport const useFx = () => Pool;\n',
    expect: [IMP],
  },
  {
    name: "route.ts: pg 차단 + 상대 경로 금지 유지, fetch 허용",
    path: "src/app/api/fx/route.ts",
    code: 'import { Pool } from "pg";\n\nimport { cn } from "../../../lib/utils/cn";\nexport const x = [Pool, cn];\nexport const GET = (): Promise<Response> => fetch("https://x");\n',
    expect: [IMP, IMP],
  },
  {
    name: "proxy.ts: DB 패키지 차단",
    path: "src/proxy.ts",
    code: 'import { PrismaClient } from "@prisma/client";\nexport const x = PrismaClient;\n',
    expect: [IMP],
  },
  {
    name: "repository: DB 패키지 허용",
    path: "src/http/fxa/repository.ts",
    code: 'import { Pool } from "pg";\nexport const x = Pool;\n',
    expect: [],
  },
  {
    name: "factory: DB 패키지 허용",
    path: "src/http/fxa/factory.ts",
    code: 'import { MongoClient } from "mongodb";\nexport const x = MongoClient;\n',
    expect: [],
  },
  {
    name: "db: DB 패키지 허용",
    path: "src/db/fx-client.ts",
    code: 'import { Pool } from "pg";\nexport const x = Pool;\n',
    expect: [],
  },
];

// ─── 다른 cwd에서도 같은 결과 ───────────────────────────────────────────────
// 프로세스 cwd를 프로젝트 밖(kelo 루트·모노레포 루트)에 두고 lint — resolver가 cwd 기준이면 `@/` alias가
// 안 풀려 boundaries·import/no-cycle이 조용히 빠진다. 키는 example 프로젝트 경로, cwd는 test 파일이 정한다.
// realPath: 디스크에 있는 파일 경로(import/no-cycle을 켠 채로 검사).
const NEST_SERVICE_TO_PROVIDER = nestjsFixtures.find(
  (f) => f.name === "service → provider 차단",
);
const NEXT_PAGE_COMPONENT_TO_FACTORY = nextjsFixtures.find(
  (f) => f.name === "page-component → hook 허용, factory 차단",
);
const NEXT_CYCLE = {
  name: "mapper → factory 순환 (import/no-cycle) + 경계 위반",
  path: "src/http/user/mapper.ts",
  code: 'import { createUserService } from "@/http/user/factory";\nexport const x = createUserService;\n',
  expect: [BD, "import/no-cycle@warn"],
  realPath: true,
};

export const crossCwdFixtures = {
  "example/nestjs": [NEST_SERVICE_TO_PROVIDER],
  "example/nextjs": [NEXT_PAGE_COMPONENT_TO_FACTORY, NEXT_CYCLE],
  "example/nx-monorepo/apps/api": [
    {
      name: "미분류 대상 import (alias 해석 필요)",
      path: "src/modules/order/service/fx.service.ts",
      code: "import pkg from '@/../package.json';\nexport const x = pkg;\n",
      expect: [UNKNOWN_DEP],
    },
  ],
  "example/nx-monorepo/apps/admin": [
    NEXT_PAGE_COMPONENT_TO_FACTORY,
    NEXT_CYCLE,
  ],
};

// ─── `eslint -c <프로젝트>/eslint.config.mjs`를 프로젝트 밖 cwd에서 ─────────────
// `files`·`ignores` glob이 cwd 기준으로 풀리면 files 블록 규칙과 전역 ignores가 빠진다 (kelo 블록의 basePath가 막는다).
const NEST_SERVICE_AXIOS = nestjsFixtures.find(
  (f) => f.name === "service: typeorm·axios·node:fs 차단",
);
const NEXT_DOMAIN = nextjsFixtures.find(
  (f) => f.name === "domain: ky·navigator·globalThis.fetch·동적 import 차단",
);
const NEXT_UI_FETCH = nextjsFixtures.find(
  (f) => f.name === "shared-ui: ky·fetch 차단",
);
const NEXT_PAGE_SYNTAX = nextjsFixtures.find(
  (f) => f.name === 'page: React.FC·component="a"·Hook 호출은 error',
);

export const dashCFixtures = {
  "example/nestjs": {
    lint: [NEST_SERVICE_AXIOS, NEST_SERVICE_TO_PROVIDER],
    ignored: ["dist/main.js", "coverage/index.html"],
  },
  "example/nextjs": {
    lint: [NEXT_DOMAIN, NEXT_UI_FETCH, NEXT_PAGE_SYNTAX],
    ignored: ["src/http/_generated/types.ts", ".next/server/x.js"],
  },
  "example/nx-monorepo/apps/api": {
    lint: [NEST_SERVICE_AXIOS],
    // kelo.lint.json `ignores` (projectIgnoresBlock)
    ignored: ["dist/main.js", "src/libs/shared/legacy-helper.ts"],
  },
  "example/nx-monorepo/apps/admin": {
    lint: [NEXT_UI_FETCH, NEXT_PAGE_SYNTAX],
    ignored: ["src/http/_generated/types.ts"],
  },
};
