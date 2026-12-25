# Conventions

## 에러

- 처리할 수 있는 구체적인 예외만 잡는다. `except Exception`은 진입점(CLI·작업 루프)에서만 쓰고 원인을 로그로 남긴다.
- 외부 응답이 비었거나 형식이 다르면 기본값으로 덮지 않고 실패로 드러낸다.

## 구조

- 계산·판단 로직은 순수 함수로 두고, 네트워크·파일·시계 접근은 호출하는 쪽에서 값으로 넘긴다.
- import만으로 네트워크 호출이나 파일 쓰기가 일어나지 않게 한다.

## 설정·비밀값

- 환경 변수는 설정 모듈 한 곳에서만 읽는다. 비밀값은 코드·로그·예외 메시지에 넣지 않는다.

## 타입

- 공개 함수의 인자와 반환값에 타입을 적는다. 모듈 사이로 넘기는 구조화된 값은 `dict` 대신 `dataclass` 등으로 정의한다.

## 테스트

- `tests/`에 두고, 외부 서비스는 가짜 구현으로 바꿔 네트워크 없이 실행되게 한다.


---

## Project-specific

@CONVENTIONS.PROJECT.md

See [CONVENTIONS.PROJECT.md](./CONVENTIONS.PROJECT.md) for project-specific required reading.
