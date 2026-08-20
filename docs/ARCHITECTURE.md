# Architecture

This application is an evidence-first agent-readiness auditor for ecommerce agencies.

## Trust boundary

Unverified third-party targets are analyzed with GET/HEAD requests only. Their transaction-readiness score is always labeled **inferred**. Only fixture stores hosted by this deployment may use an executed simulated cart journey. Active tests on customer domains require domain verification and are outside v1.

All target-derived content is untrusted. Network access must flow through the safe-fetch layer; redirects and constructed platform endpoints receive identical validation. Evidence is rendered as text, never raw HTML.

## Runtime

- Next.js App Router on the Node.js runtime
- NDJSON streaming audit API
- Browser-local history and branding
- Self-contained share payloads only below a strict size cap
- No authentication, server-side report IDs, database, billing, or third-party mutations

## Frozen contracts

The public structures in `types/audit.ts` are shared integration contracts. Parallel implementation may extend them additively but must not rename or remove fields.

## Ownership

- Agent A: audit engine, safe fetch, parsers, scoring, API, engine tests
- Agent B: marketing/report UI, browser storage, safe sharing, styles
- Agent C: owned fixtures, methodology/copy, README, CI
