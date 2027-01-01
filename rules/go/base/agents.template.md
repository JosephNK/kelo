# {{PROJECT_NAME}}

**Before writing code, read:**

- @{{DOCS_DIR}}ARCHITECTURE.md — folder structure and import direction (enforced by lint)
- @{{DOCS_DIR}}CONVENTIONS.md — team conventions lint cannot enforce

## Rules

- After changing code, run `sh .kelo/lint.sh` (golangci-lint with formatters, pinned version) and `go test ./...`, and fix errors in code, not in config. `sh .kelo/lint.sh --fix` applies automatic fixes.
- Never modify or bypass rules on your own — ask the user first. `.kelo/**` is kelo-managed (edits are blocked); do not add `//nolint` to silence a rule.
- Project-specific golangci-lint settings go in `.golangci.yml`; `.kelo/lint.sh` runs it in addition to the kelo rules.
- Manage dependencies with `go get` and `go mod tidy`; never edit `go.sum` by hand.
- Commits follow Conventional Commits (`type: subject`). If the repository root has `.githooks/`, run `git config core.hooksPath .githooks` once after cloning to enable the hooks.

See @AGENTS.PROJECT.md for project-specific guidance.
