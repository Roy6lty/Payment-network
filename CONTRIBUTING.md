# Contributing

This project uses Gitflow and a local Markdown issue tracker. Keep changes
small, tested, and reviewable. For agent-assisted work, follow the pre-phase and
post-phase gates in `docs/agents/feature-workflow.md`.

## Prerequisites

- Node.js and npm
- Access to the repository
- Docker and Docker Compose for Redis and the OpenTelemetry Collector, if you
  need the full local stack
- `gh` for GitHub pull requests, if you use the CLI

Install dependencies:

```bash
npm install
```

## Branch model

| Branch | Purpose |
| --- | --- |
| `main` | Production. Only release and hotfix merges. Tag every release. |
| `develop` | Integration. Feature work lands here first. |
| `feature/<slug>` | One feature or ticket. Branch from `develop`; PR back to `develop`. |
| `release/<version>` | Release stabilization. Branch from `develop`; merge to `main` and back to `develop`. |
| `hotfix/<version>` | Production emergency. Branch from `main`; merge to `main` and `develop`. |

Rules:

- Never commit directly to `main`.
- Avoid committing directly to `develop`; use a pull request.
- Keep branch names lowercase and hyphenated.
- Delete feature branches after merge.
- Tag releases on `main`, for example `v0.1.0`.

## Day-to-day workflow

1. Update `develop`:
   ```bash
   git checkout develop
   git pull --ff-only
   ```
2. Create a branch:
   ```bash
   git checkout -b feature/signing-key-invalidation
   ```
3. Make a focused change. Update tests and documentation with it.
4. Format, lint, test, and build:
   ```bash
   npx prettier --write "services/**/*.ts" "libs/**/*.ts" "test/**/*.ts" "src/**/*.ts"
   npm test
   npm run lint
   npm run build:api-gateway
   npm run build:identity-service
   ```
   Build the services you changed, or run `npm run build:services` for all of
   them.
5. Review the diff before committing:
   ```bash
   git status
   git diff
   git diff --check
   ```
6. Commit only intended files. Do not use `git add -A` when unrelated untracked
   files are present.
7. Push and open a pull request into `develop`.

## Commit messages

Use Conventional Commits:

```text
<type>(<scope>): <summary>
```

Common types:

- `feat` — user-visible feature
- `fix` — bug fix
- `refactor` — behaviour-preserving restructuring
- `test` — tests only
- `docs` — documentation only
- `chore` — tooling, dependencies, or repository maintenance
- `perf` — performance improvement

Examples:

```text
feat(telemetry): add correlated request logs
fix(api-gateway): enforce signing-key revocation SLA
docs: add contributor and coding standards
```

Use the imperative mood in the summary. Put the reason and any migration notes
in the body. Reference the relevant issue file when one exists.

## Pull requests

- Target `develop` for features and fixes.
- Keep one logical change per pull request.
- Include a short summary, the test commands you ran, and any configuration or
  contract changes.
- Link the issue file from `.scratch/` when applicable.
- Require passing tests and lint before merge.
- Prefer a merge commit for feature PRs so the Gitflow history is preserved.
- Do not merge with failing checks or unresolved review findings.

## Releases

1. Branch from `develop`:
   ```bash
   git checkout develop
   git pull --ff-only
   git checkout -b release/0.2.0
   ```
2. Stabilize: fix release-only issues, update versions and documentation.
3. Run the full checks:
   ```bash
   npm test
   npm run lint
   npm run build:services
   ```
4. Merge the release branch into `main` and tag it:
   ```bash
   git checkout main
   git pull --ff-only
   git merge --no-ff release/0.2.0
   git tag -a v0.2.0 -m "v0.2.0"
   git push origin main --tags
   ```
5. Merge `main` back into `develop` so the release commit is not lost:
   ```bash
   git checkout develop
   git merge --no-ff main
   git push origin develop
   ```
6. Delete the release branch.

## Hotfixes

1. Branch from `main`:
   ```bash
   git checkout main
   git pull --ff-only
   git checkout -b hotfix/0.2.1
   ```
2. Fix the production issue and add a regression test.
3. Merge into `main`, tag the patch release, then merge `main` back into
   `develop`.
4. Delete the hotfix branch.

## Issue tracking

Issues and specs live as Markdown under `.scratch/<feature>/`.

- A feature spec is `.scratch/<feature>/spec.md`.
- Implementation tickets are one file per ticket in
  `.scratch/<feature>/issues/`, numbered from `01`.
- Record state with a `Status:` line near the top.
- Append conversation history under a `## Comments` heading instead of rewriting
  the ticket body.
- Set blockers with a `Blocked by:` line listing ticket numbers.

Do not create implementation tickets for work that is already small and fully
scoped in the current conversation. The tracker is for work that must survive a
context change or be handed to another agent.

## Security and secrets

- Never commit `.env`, private keys, API keys, tokens, or credentials.
- Do not paste secrets into issues, pull requests, logs, or test fixtures.
- Use environment variables for configuration and document them in
  `README.md`.
- Treat `IDENTITY_ADMIN_TOKEN` and any internal service token as production
  secrets. Rotate them if they are exposed.
- Keep internal services and admin endpoints off the public network.

## Documentation

Update documentation with the change, not afterward:

- `README.md` for setup, commands, environment variables, and high-level flow.
- `services/README.md` for service contracts and failure behaviour.
- `contracts/` for wire formats and events.
- `CODING_STANDARDS.md` when the team agrees on a new coding rule.

## Before you open a PR

- [ ] The branch is based on the correct upstream branch.
- [ ] The change is focused and has one purpose.
- [ ] Tests cover success, rejection, and dependency-failure paths.
- [ ] `npm test` passes.
- [ ] `npm run lint` passes.
- [ ] The affected service builds.
- [ ] New environment variables are documented.
- [ ] New or changed contracts are versioned and documented.
- [ ] No secrets or unrelated files are included.
- [ ] `git diff --check` is clean.
