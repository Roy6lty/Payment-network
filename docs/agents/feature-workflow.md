# Feature development flow

This repo uses two skill packs for different phases:

- **Matt Pocock skills** for the pre-phase: agree on what to build before code.
- **pstack (Lauren Tan)** for the post-phase: prove the change works and review it
  adversarially.

Keep the packs in separate phases. Do not leave both as always-on defaults in
one session, or the agent will switch between "ask first" and "build first"
unpredictably.

## Pre-phase: decide what to build

Use these in order. Stay in one context window until tickets exist.

1. **`/research`** (optional) when the answer depends on facts you do not have.
   It writes a cited note into the repo. Do not use it to avoid thinking.
2. **`/grill-with-docs`** in this repo. It runs the same interview as
   `/grill-me` but records terms in `CONTEXT.md` and decisions in ADRs.
   Use **`/grill-me`** only outside a repo or when you explicitly want no
   written trail.
3. **`/to-spec`** to turn the settled conversation into a spec. Do not
   re-interview; synthesize. Include the test seams and the evidence that will
   count as "done".
4. **`/to-tickets`** to split the spec into vertical tracer bullets with
   blocking edges. Each ticket must be independently verifiable.
5. **`/implement`** per ticket, in a fresh context. It drives `/tdd`
   internally, one red-green slice at a time.

Pre-phase exit criteria:

- The grilling frontier is empty; no decision is silently assumed.
- `CONTEXT.md` and ADRs reflect any new domain language or hard decisions.
- The spec is published and marked `ready-for-agent`.
- Every ticket has blocking edges and a demonstrable outcome.
- The seams under test and the proof commands are named before tests are
  written.

## Build-phase: tests at seams

`/tdd` is the implementation loop, not a test-writing phase bolted on later.

- Test behavior through public interfaces, not internals.
- Agree seams before writing tests. Prefer one high seam over many low ones.
- Write one failing test, then the smallest implementation, then repeat.
- For bugs, reproduce first and keep the reproduction as the regression test.
- Refactoring belongs to review, not the red-green loop.

`/implement` must run typechecks and focused tests during the loop, then the
full suite once at the end.

## Post-phase: prove it works

Run these after implementation, before commit or merge.

1. **`/code-review`** against the fixed point. It reviews two axes:
   **Standards** (repo standards and code smells) and **Spec** (the originating
   ticket/spec). Resolve or explicitly accept every finding.
2. **Adversarial review** with pstack `interrogate`. Try to break the change.
   A finding only counts if you can show the failing command or reproduced
   behavior. Style opinions and hypothetical risks are labelled as judgement
   calls, not failures.
3. **Blast-radius review** with pstack `blast-radius`. Ask what else can break:
   shared contracts, cache keys, migrations, env changes, retries, timeouts, and
   callers outside the diff.
4. **Proof of work** with pstack `principle-prove-it-works`. Capture the real
   command output. "It compiles", an agent summary, or a cached screenshot is
   not proof.
5. **Verification skill** with pstack `create-verification-skill` when the same
   manual checks recur. Encode them as a project script or test rather than
   repeated prose.

pstack skills are installed under `~/.agents/skills`; start multi-step work
with `poteto-mode` or invoke the focused skills by name. This is a skills-only
install, so there is no automatic routing hook. The shared `tdd` name is already
provided by the Matt skills, so pstack's `tdd` entry was not linked to avoid
shadowing it.

## Test types

Choose by risk, not by habit.

| Type | Use when | Evidence |
| --- | --- | --- |
| Seam/unit | One behavior at a public interface | Failing test first, then green |
| Integration | Real adapter, database, Redis, or HTTP boundary | Test exercises the real seam |
| Contract | Service API, event payload, or shared schema changes | Producer and consumer agree |
| End-to-end | A user or client path crosses services | One command drives the path |
| Regression | A bug was reported or reproduced | Red before fix, green after |
| Property/fuzz | Input space is large or parsing is risky | Invariant holds across generated cases |
| Performance | Latency, throughput, or allocation changed | Before/after measurement |
| Security/authz | Auth, tokens, secrets, input validation, or revocation | Negative and abuse cases pass |
| Resilience | Timeouts, retries, circuit breakers, or downstream failure | Failure injection behaves as specified |
| Migration | Schema, backfill, or data shape changes | Up, verify, and rollback path |
| Visual/UI | Layout or interaction parity matters | Browser check or screenshot diff |
| Smoke | Built artifact or deploy changed | Health and critical path after start |

## Review types

| Review | Question |
| --- | --- |
| Spec | Does the diff implement the ticket, no more and no less? |
| Standards | Does it follow `CODING_STANDARDS.md` and `CONTRIBUTING.md`? |
| Test quality | Are tests at confirmed seams, behavior-based, and independent? |
| Security | Are authz, secrets, redaction, and input validation correct? |
| Blast radius | What existing behavior or contract could this break? |
| Operability | Are logs, metrics, health checks, and rollback understood? |
| Adversarial | Can the change be made to fail with a reproducible command? |

## Definition of done

- The ticket and spec are linked in the PR.
- The red test exists for new behavior or the bug fix.
- Tests match the risk table and pass at the agreed seams.
- `npm test`, `npm run lint`, and the affected service builds pass.
- `git diff --check` is clean.
- `/code-review` findings are resolved or explicitly accepted.
- The PR contains the proof commands and their real output.
- Env, contract, and documentation changes are included.
- The rollback path is stated when the change is irreversible or risky.

## When to skip the full flow

Skip the pre-phase for typos, comments, renames, and tiny docs fixes. Still run
the relevant checks. Use `/tdd` alone for a small behavior change, and
`/code-review` alone when you only need review of an existing branch or PR.
