# Go 구조

## 프로젝트 구조

```
├── cmd/
│   └── <app>/main.go       # 조립 — 의존성을 만들어 연결만 한다. 모두 import 가능
└── internal/
    ├── <domain>/           # 도메인 — 모델·로직과 필요한 인터페이스 (예: order, pricing)
    ├── handler/            # 인바운드 어댑터 — HTTP·gRPC 요청
    ├── consumer/           # 인바운드 어댑터 — 메시지·작업 수신
    ├── store/              # 아웃바운드 어댑터 — DB·캐시·파일 저장 (필요하면 store/postgres/, store/redis/)
    ├── queue/              # 아웃바운드 어댑터 — 메시지 발행
    └── client/<name>/      # 아웃바운드 어댑터 — 외부 API
```

- 새 코드는 위 이름을 쓴다. 이미 쓰고 있다면 아래 이름도 같은 어댑터로 인식한다.
  - `handler/`: `handlers/`, `api/`, `httpapi/`, `http/`, `rest/`, `grpc/`, `controller/`, `controllers/`, `server/`, `router/`, `middleware/`
  - `store/`: `storage/`, `repository/`, `repo/`, `database/`, `db/`, `persistence/`, `postgres/`, `mysql/`, `sqlite/`, `mongo/`, `redis/`
  - 어댑터를 한곳에 모은 `adapter/`, `adapters/` (안쪽의 어댑터끼리는 검사하지 않음)
- 그 밖의 `internal/` 패키지는 모두 도메인으로 검사한다. 위 이름은 도메인 이름으로 쓸 수 없다 (예: 매장은 `store/` 대신 `shop/`).
- 도메인은 어댑터를 import하지 않는다. 필요한 기능을 인터페이스로 정의하고, 구현은 `cmd/`에서 넘겨받는다.
- 도메인은 `net/http`·`database/sql`과 웹 프레임워크·DB 드라이버·메시지 큐 패키지를 import하지 않는다.
- 어댑터는 도메인을 import할 수 있지만, 역할이 다른 어댑터는 import하지 않는다 (같은 역할끼리는 가능: `server/` → `handler/`).
