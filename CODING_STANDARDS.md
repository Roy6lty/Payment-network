# Coding Standards

This document describes how code in this repository is expected to be written.
It is deliberately small and concrete. When a rule here conflicts with a
generated framework pattern, prefer the framework pattern and update this
document.

## Language and runtime

- Write TypeScript in strict mode. Do not weaken `tsconfig.json` settings to get
  a change through review.
- The repository is ESM (`"type": "module"`). Use `import`/`export`, never
  `require`.
- Relative imports must include the `.js` extension, even when the source file
  is `.ts`, because Node resolves the compiled output.
- Use `import type` for type-only imports.
- Prefer `node:`-prefixed imports for Node built-ins, for example
  `node:crypto` and `node:url`.
- Do not use default exports. Use named exports.

## Formatting and linting

- Prettier is the formatter. The repository uses single quotes and trailing
  commas.
- Run Prettier on changed files, then run the type-aware linter:
  ```bash
  npx prettier --write "services/**/*.ts" "libs/**/*.ts" "test/**/*.ts" "src/**/*.ts"
  npm run lint
  ```
- Do not disable lint rules inline unless the exception is explained in the
  same change.
- Keep diffs focused. Do not reformat unrelated files.

## Naming

- Source files use kebab-case: `signing-key-resolver.ts`,
  `payment-intent.types.ts`.
- Classes, interfaces, decorators, and Nest providers use PascalCase.
- Functions, variables, and parameters use camelCase.
- Module-level constants use UPPER_SNAKE_CASE only when they are genuinely
  constant configuration values.
- Interfaces describe capabilities or shapes and do not use an `I` prefix.
- Environment variables use UPPER_SNAKE_CASE and must be documented in
  `README.md`.
- Test files sit next to the code they test and end in `.spec.ts`.
- Name a dependency for what it is. Prefer `publisher` over `events`,
  `resolver` over `helper`, and `store` over `manager`.

## Module boundaries

- One service, one responsibility. `services/api-gateway` handles edge
  concerns, `services/identity-service` handles key lifecycle, and so on.
- Reusable, process-agnostic infrastructure belongs in `libs/`.
- Language-neutral wire formats and event schemas belong in `contracts/`.
- Do not import one service's source files from another service. Share code
  through `libs/` or duplicate a small, stable contract deliberately.
- Keep controllers thin. Put validation in DTOs, persistence in stores, and
  cross-cutting concerns in guards, filters, or interceptors.
- Prefer constructor injection over module-level singletons.
- Use an abstract class or a dedicated token for a substitutable dependency when
  tests or multiple implementations need to replace it.

## Errors and security

- Fail closed on authentication, signature, nonce, rate-limit, and key-resolution
  failures. Do not fall back to accepting a request because a dependency is
  unavailable.
- Use Nest HTTP exceptions (`BadRequestException`,
  `ServiceUnavailableException`, and so on) rather than returning ad hoc error
  objects.
- Never log or return secrets, private keys, signatures, nonces, auth headers,
  cookies, OTPs, or raw request bodies.
- Use constant-time comparison for secret tokens.
- Treat internal endpoints as internal: require a token and keep the service off
  the public network.
- Validate everything that crosses a trust boundary: request DTOs, Redis
  messages, identity-service responses, and event payloads. Reject malformed or
  unknown-version payloads.
- Add explicit timeouts to outbound calls. Do not allow a dependency to hang a
  request indefinitely.

## Configuration

- Read configuration from environment variables at the process boundary.
- Every environment variable must appear in the root `README.md` table and, when
  service-specific, in `services/README.md`.
- Provide safe defaults only when the default cannot silently weaken security.
  If an optional integration has no safe default, leave it disabled and log that
  it is disabled.
- Production must not use in-memory nonce or rate-limit stores. Document any
  in-memory state as process-local, non-durable, and reset on restart.
- Distinguish required values from optional ones. An empty optional URL disables
  the feature; a missing required value fails startup with a clear error.

## Persistence and Redis

- The shared Redis instance is tuned with `appendonly yes`, `appendfsync always`,
  and `maxmemory-policy noeviction`. Do not add unbounded keys or streams to it.
- Prefer expiry-based keys over manual cleanup.
- Pub/sub is best effort. Any correctness guarantee that must survive a missed
  message needs a durable fallback such as a TTL, a database, or a durable
  stream on an isolated instance.
- Clear or reconcile local caches after a reconnect when stale state could
  otherwise outlive its source of truth.

## Telemetry

- Use `@app/telemetry` for logs, request context, and tracing.
- Log structured events with stable `event_name` values. Add new event names to
  `contracts/telemetry/v1/events.md` first.
- Include `request_id`, `correlation_id`, and `trace_id` where the telemetry
  library provides them. Do not invent parallel request identifiers.
- Redact secrets before logging. Never build log messages by string-concatenating
  raw headers or bodies.

## Contracts

- Version contracts by directory: `contracts/<domain>/v<major>/`.
- A contract change that removes or reinterprets a field is a major version
  change.
- Document the channel name, payload shape, version, and delivery semantics for
  every event.
- Keep publisher and subscriber constants in sync. If the same contract is used
  by more than one service, prefer a shared library over duplicated literals.

## Tests

- Use Vitest. Keep unit and HTTP tests deterministic and offline; mock `fetch`
  and Redis clients rather than requiring external services.
- Cover the happy path, each rejection path, and dependency-failure behaviour.
- For cache and retry logic, test expiry and invalidation explicitly. Prefer
  fake timers over `sleep`.
- For security-sensitive code, test the negative cases: missing auth, wrong auth,
  revoked keys, malformed events, and stale timestamps.
- Every behaviour change needs a test that fails without the change.
- Run the full suite before opening a pull request:
  ```bash
  npm test
  npm run lint
  ```

## Documentation

- Update `README.md` for new commands, environment variables, and user-facing
  behaviour.
- Update `services/README.md` for service contracts, request flows, and failure
  modes.
- Update `contracts/` before or with the code that consumes a changed contract.
- Prefer short examples over prose. Show the command, request, or payload the
  reader can copy.
- Comments should explain why, not restate what the code does. If a name or
  structure needs a comment to be understandable, improve the name or structure
  first.

## Review checklist

- The change has a single, explainable purpose.
- Names reveal intent.
- No cross-service source imports.
- Errors fail closed and do not leak secrets.
- New configuration is documented.
- New contracts are versioned.
- Tests cover success, rejection, and dependency failure.
- `npm test`, `npm run lint`, and the affected service build pass.
