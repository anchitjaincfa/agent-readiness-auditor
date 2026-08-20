# Architecture

This application is an evidence-first agent-readiness auditor for ecommerce agencies.

## Trust boundary

Unverified third-party targets are analyzed with GET/HEAD requests only. Their transaction-readiness claims are always labeled **inferred**. Only fixture routes hosted by this deployment may use an executed simulated cart journey. Active tests on customer domains require domain verification and are outside v1.

The client-supplied `demo` field is only a hint. The server ignores the submitted target when a demo is requested, constructs the URL from the current request origin plus an exact allowlisted fixture path, and derives `AuditExecution` itself. No client field can grant fixture or execution status.

`AuditExecution` is the sole source of truth for inferred versus executed language. Scores and UI copy must derive their qualifier from it; other result fields must not duplicate that state.

All target-derived content is untrusted. Network access must flow through the safe-fetch layer. It must resolve and pin the public address used for the actual connection, validate every address returned by DNS, block private/reserved IPv4 and IPv6 including mapped addresses and CGNAT, manually validate redirects, and apply the same checks to constructed platform URLs. Evidence is rendered as text, never raw HTML.

## API protocol

`POST /api/audit` returns `application/x-ndjson; charset=utf-8`. Each line is one complete `AuditStreamEvent` followed by `\n`. The stream emits zero or more ordered `trace` events, then exactly one terminal `result` or `error` event, and no data afterward. The server flushes events as real observations become available; the client does not invent progress events.

For demos, the server derives the owned fixture URL from `new URL(request.url).origin` and an exact route allowlist. External URLs remain the submitted public URL after validation.

## Runtime and abuse controls

- Next.js App Router on the Node.js 22 runtime
- 30-second function ceiling with a shorter explicit global audit deadline
- At most four same-origin network requests per audit and bounded concurrency
- Per-instance request throttling plus same-origin browser checks; documented as best-effort until durable rate limiting exists
- Browser-local history and branding
- Self-contained share payloads only below a strict size cap
- No authentication, server-side report IDs, database, billing, or third-party mutations

## Frozen contracts and dependencies

The public structures in `types/audit.ts` are shared integration contracts. Agent A is their sole owner and may extend them additively only. Agents B and C consume them read-only.

The root configuration, package manifest, and lockfile are fixed before fan-out. Parallel agents may not add dependencies. If a missing dependency is unavoidable, the agent must stop and report it rather than edit shared configuration.

## Ownership

- Agent A: `lib/audit/**`, `lib/fetch/**`, `lib/parsers/**`, `lib/scoring/**`, `app/api/audit/**`, `tests/engine/**`, and additive-only `types/audit.ts`
- Agent B: `app/page.tsx`, `app/scan/**`, `app/report/**`, `components/**`, `lib/storage/**`, `lib/share/**`, `app/globals.css`, and `app/layout.tsx`
- Agent C: `app/fixtures/**`, `app/methodology/**`, user-facing methodology copy, `README.md`, and `.github/workflows/ci.yml`

See `docs/FIXTURE_SPEC.md` for the cross-branch fixture contract.
