# {{PROJECT_NAME}}

**Before writing code, read:**

- @{{DOCS_DIR}}CONVENTIONS.md — team conventions lint cannot enforce

## Rules

- After changing code, run `sh .kelo/lint.sh` (ruff check + format, pinned version) and fix errors in code, not in config. `sh .kelo/lint.sh --fix` applies safe fixes.
- Never modify or bypass rules on your own — ask the user first. `.kelo/**` is kelo-managed (edits are blocked); do not add `# noqa` or `# fmt: off` to silence a rule.
- Project-specific ruff settings go in `ruff.toml` (or the existing `[tool.ruff]` in `pyproject.toml`).
- Manage dependencies with uv (`uv add`, `uv run`), never `pip install`.
- Commits follow Conventional Commits (`type: subject`). If the repository root has `.githooks/`, run `git config core.hooksPath .githooks` once after cloning to enable the hooks.

See @AGENTS.PROJECT.md for project-specific guidance.
