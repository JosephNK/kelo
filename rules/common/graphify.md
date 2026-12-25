<!-- Managed by kelo (/kelo:setup). 직접 수정하지 말 것 — 재실행 시 덮어쓴다. 끄려면 kelo.yaml에 graphify: false -->

# graphify

`graphify-out/`은 git에 올리지 않는 로컬 지식 그래프다. `.husky/pre-push`가 코드·문서 변경 시 LLM 없이 갱신한다. 아래 명령은 모두 저장소 루트에서 실행한다.

## 조회

`graphify-out/graph.json`이 있으면 코드베이스를 파악할 때 파일 검색(grep·glob)이나 읽기 전에 그래프를 먼저 조회한다. 코드를 탐색하는 서브에이전트에 위임할 때도 이 지침을 프롬프트에 넣는다.

- 여러 파일에 걸친 구조·흐름: `graphify query "<질문>"`
- 정의·호출 위치: `graphify def <이름>`, `graphify callers <이름>`
- 파일을 import하는 곳: `graphify importers <파일>`

그래프는 마지막 push 시점 기준일 수 있다. 수정하거나 단정하기 전에 가리킨 파일을 직접 확인하고, 결과가 없거나 graphify가 없으면 평소처럼 검색한다.

## 갱신

- push 출력에 `/graphify --update 필요`가 나오면 이어서 `/graphify --update`를 실행한다.
- `/graphify`(첫 분석 포함)로 문서 의미 분석이 성공하면 `git rev-parse HEAD > graphify-out/.kelo_semantic_commit`으로 기준 커밋을 기록한다. 실패하면 기록하지 않는다.
