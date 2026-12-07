# 02 — Validate gateway inputs and cap request size

**What to build:** The gateway rejects malformed or oversized create/confirm payloads before proxying them, returning clear `400` or `413` responses. Unknown fields, invalid amounts/currency/expiry, and over-length strings are refused; valid traffic is unchanged.

**Blocked by:** None — can start immediately.

**Status:** resolved

- [x] Unknown fields, invalid amount/currency/expiry, and over-length strings return `400`.
- [x] Request bodies above the configured limit return `413`.
- [x] Valid requests and the existing sandbox e2e flow still pass.
- [x] Size and length limits are configurable.

**Resolution:** Added `class-validator` DTOs with a global `APP_PIPE` (`whitelist`,
`forbidNonWhitelisted`, `transform`), a shared `configureHttp` that sets the JSON
body limit to `REQUEST_BODY_LIMIT` (default `16kb`), env-driven string limits, and
HTTP tests for each rejection plus the `413` path.
