# 09 — Production telemetry via Observe

**What to build:** The gateway is linked to NestJS Observe so traces, errors, and logs are visible in production. A request and an error can be inspected in Observe, with no secrets or signatures transmitted.

**Blocked by:** 07 — Correlated structured logging and tracing.

**Status:** ready-for-agent

- [ ] The Observe module is registered and its credentials are configured.
- [ ] A request and an error appear in Observe with trace and log context.
- [ ] No secrets, signatures, or raw bodies are transmitted.
- [ ] Setup is documented for the next environment.
