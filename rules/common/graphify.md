<!-- Managed by kelo (/kelo:setup). 직접 수정하지 말 것 — 재실행 시 덮어쓴다. 끄려면 kelo.yaml에 graphify: false -->

# graphify

`graphify-out/`은 git에 올리지 않는 로컬 지식 그래프다. `.husky/pre-push`가 코드·문서 변경 시 LLM 없이 갱신한다. 아래 명령은 모두 저장소 루트에서 실행한다.

- push 출력에 `/graphify --update 필요`가 나오면 이어서 `/graphify --update`를 실행한다.
- `/graphify`(첫 분석 포함)로 문서 의미 분석이 성공하면 `git rev-parse HEAD > graphify-out/.kelo_semantic_commit`으로 기준 커밋을 기록한다. 실패하면 기록하지 않는다.
