/**
 * 레이어 간 import 관계 (allow-list). 기본 disallow 정책 위에 아래 조합만 허용.
 * `scope: "module"`의 모듈 레이어 대상은 같은 모듈만, 다른 모듈로는 `scope: "cross-module"`의 공개 계약(model·port)만 허용한다 — 모듈 간 결합 차단.
 */
export const baseBoundaryRules = [
  // model — 자기 자신 + common-pure만 (순수 TS 유지, framework-coupled common 차단)
  // common-pure 확장으로 utils/events 등을 풀고 싶으면 element pattern에 폴더 append
  {
    from: { type: "model" },
    allow: { to: { type: ["model", "common-pure"] } },
    scope: "module",
  },
  // exception — common의 베이스 예외를 상속하여 정의
  {
    from: { type: "exception" },
    allow: {
      to: { type: ["exception", "module-common", "common", "common-pure"] },
    },
    scope: "module",
  },
  // port — 인터페이스 시그니처에 model과 공용 타입만 사용
  {
    from: { type: "port" },
    allow: {
      to: { type: ["model", "module-common", "common", "common-pure"] },
    },
    scope: "module",
  },
  // service — UseCase. port를 주입받아 도메인 로직 수행
  // controller/provider/dto는 의도적으로 제외 (헥사고날 역방향 의존 방지). 외부 I/O(infrastructure)는 Port 뒤로 — shared만 허용
  {
    from: { type: "service" },
    allow: {
      to: {
        type: [
          "model",
          "port",
          "exception",
          "module-common",
          "common",
          "common-pure",
          "infrastructure-shared",
        ],
      },
    },
    scope: "module",
  },
  // controller — HTTP 경계. port/dto 조합으로 요청 처리
  // service를 직접 import하지 않고 port를 통해 사용 (DI 컨테이너가 service 바인딩)
  {
    from: { type: "controller" },
    allow: {
      to: {
        type: [
          "port",
          "dto",
          "model",
          "exception",
          "module-common",
          "common",
          "common-pure",
          "libs",
          "infrastructure-shared",
        ],
      },
    },
    scope: "module",
  },
  // strategy — Inbound 어댑터 변종 (Passport/알고리즘). controller 정책 + 같은 모듈 strategy 간 상속·조합 허용
  {
    from: { type: "strategy" },
    allow: {
      to: {
        type: [
          "strategy",
          "port",
          "dto",
          "model",
          "exception",
          "module-common",
          "common",
          "common-pure",
          "libs",
          "infrastructure-shared",
        ],
      },
    },
    scope: "module",
  },
  // provider — Port 구현체. 같은 모듈의 ORM 엔티티 간 상호 참조로 provider→provider 허용
  // (다른 모듈 엔티티와는 관계 대신 ID 컬럼으로 참조). libs는 외부 SDK/유틸 wrapper
  // exception — Port 구현체가 같은 모듈의 도메인 예외를 던질 수 있다 (다른 모듈 예외는 cross-module 미허용)
  {
    from: { type: "provider" },
    allow: {
      to: {
        type: [
          "port",
          "model",
          "exception",
          "module-common",
          "common",
          "common-pure",
          "infrastructure",
          "infrastructure-shared",
          "provider",
          "libs",
        ],
      },
    },
    scope: "module",
  },
  // dto — 내부 composition용 dto→dto 허용 (PartialType, PickType 등)
  {
    from: { type: "dto" },
    allow: {
      to: { type: ["model", "module-common", "common", "common-pure", "dto"] },
    },
    scope: "module",
  },
  // module-common — 모듈 내부 공용 헬퍼. 같은 모듈의 계약(model·port·dto) + 전역 공용만
  // (Swagger 데코레이터가 응답 dto를, 콜백 헬퍼가 port 타입을 쓰는 경우). service·provider·controller는 금지
  {
    from: { type: "module-common" },
    allow: {
      to: {
        type: [
          "module-common",
          "model",
          "port",
          "dto",
          "common",
          "common-pure",
        ],
      },
    },
    scope: "module",
  },
  // 다른 모듈로는 공개 계약만 — model은 어디서나, port는 Port를 주입받는 레이어에서
  {
    from: { type: ["model", "dto"] },
    allow: { to: { type: "model" } },
    scope: "cross-module",
  },
  {
    from: { type: ["port", "service", "controller", "strategy", "provider"] },
    allow: { to: { type: ["model", "port"] } },
    scope: "cross-module",
  },
  // (*.module.ts) — DI 조립 파일. boundaries/ignore에서 제외 처리됨
  // common — 자기 자신 + common-pure + infrastructure-shared (예외 필터·interceptor·guard의 logger 사용). infrastructure(DB 등)는 금지
  // infrastructure-shared도 common을 참조하므로 양방향 허용 — 순환은 import/no-cycle(warn)이 잡는다
  {
    from: { type: "common" },
    allow: {
      to: { type: ["common", "common-pure", "infrastructure-shared"] },
    },
  },
  // common-pure — 순수 데이터 sink. 자기 자신만 참조.
  {
    from: { type: "common-pure" },
    allow: { to: { type: "common-pure" } },
  },
  // infrastructure — 인프라끼리 + 공용만 (모듈 로직에 의존하면 안 됨)
  {
    from: { type: "infrastructure" },
    allow: {
      to: {
        type: [
          "infrastructure",
          "infrastructure-shared",
          "common",
          "common-pure",
        ],
      },
    },
  },
  // infrastructure-shared — 트랜잭션이 DB 커넥션을 쓰는 등 구현상 infrastructure 참조 허용 (re-export 통로로 쓰지 않는다)
  {
    from: { type: "infrastructure-shared" },
    allow: {
      to: {
        type: [
          "infrastructure-shared",
          "infrastructure",
          "common",
          "common-pure",
        ],
      },
    },
  },
  // libs — 독립 라이브러리. 모듈 레이어 import 금지 (조립은 *.module.ts가 담당, 모듈 ↔ libs 순환 차단)
  {
    from: { type: "libs" },
    allow: {
      to: {
        type: [
          "libs",
          "common",
          "common-pure",
          "infrastructure",
          "infrastructure-shared",
        ],
      },
    },
  },
];
