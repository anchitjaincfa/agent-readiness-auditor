# Agent Readiness Auditor

Agent Readiness Auditor is an evidence-first diagnostic for ecommerce agencies. Give it a public product-page URL and it reports what a cautious, non-rendering shopping agent can recover, where each claim came from, and which changes are most likely to improve machine comprehension and transaction readiness.

This is an early product prototype—not an autonomous buyer, checkout bot, SEO certification, or legal/compliance tool.

## Features

- Bounded retrieval of server-rendered product-page HTML.
- Extraction of identity, offer, availability, variant, specification, fulfillment, return, rating, and semantic signals with provenance.
- Researcher, gift-buyer, and decisive-mobile-shopper traversals.
- Decomposable comprehension and transaction-readiness scores.
- Explicit **observed**, **inferred**, and **executed** claim language.
- Real streamed audit traces, partial-result handling, and prioritized implementation tickets.
- Reproducible good and broken storefront fixtures.
- Browser-local report history and optional agency branding.
- Print-friendly and size-capped, self-contained report sharing.

There is currently no authentication, billing, scheduled monitoring, durable report storage, multi-page crawl, or customer-site transaction execution.

## Architecture

The app uses Next.js App Router, React, and TypeScript on Node.js 22. `POST /api/audit` emits NDJSON: ordered trace events followed by exactly one terminal result or error.

```text
Browser UI
   │ POST URL or exact demo selection
   ▼
Audit API ──► URL validation / safe fetch ──► public product page (GET/HEAD)
   ├──► parsing + provenance
   ├──► scenario traversals
   └──► scoring + findings
   │
   ▼ NDJSON trace + terminal result
Browser report / local history / capped share payload
```

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/FIXTURE_SPEC.md`](docs/FIXTURE_SPEC.md), and [`types/audit.ts`](types/audit.ts).

## Trust boundary

External targets are untrusted. Network access flows through safe fetch, which validates the URL, resolves and pins public addresses, rejects private and reserved IPv4/IPv6 ranges (including mapped addresses and CGNAT), validates every redirect, and applies request, byte, concurrency, redirect, and deadline limits. Target evidence is rendered as text, never inserted as HTML.

External stores receive passive GET/HEAD requests only, so transaction claims are always **inferred**. Only the exact, same-origin Northstar route chosen by the server can be **executed**. Client input cannot grant fixture status. The fixture cart stores nothing, reserves nothing, creates no order, and has no payment integration.

## Repository map

```text
app/                 routes and UI
  api/audit/         NDJSON endpoint
  fixtures/          good, broken, and simulated-cart fixtures
  methodology/       methodology and trust center
lib/                 safe fetch, parsing, scoring, storage, sharing
components/          reusable UI
types/audit.ts       shared protocol and result contracts
tests/               engine and integration tests
docs/                architecture and fixture contracts
.github/workflows/   remote CI
```

Some directories appear as implementation branches are integrated.

## Local development (future contributors)

Local development is optional; review and deployment can run through GitHub and the hosting provider. Install Node.js 22 and npm 10+, then:

```bash
npm ci
npm run dev
```

Open `http://localhost:3000`. Run the full check with `npm run check`, or individually:

```bash
npm run lint
npm run typecheck
npm run test:run
npm run build
```

Do not point automated tests at private networks or third-party checkout actions.

## Configuration

No environment variable is required.

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | No | Public origin for canonical URLs, product metadata, `robots.txt`, and `sitemap.xml`; otherwise uses a strictly validated Vercel production hostname, then localhost for development. |

Use an origin such as `https://auditor.example.com`, without credentials or a path. Never configure the trust boundary or fixture allowlist from a public variable.

## CI and deployment

GitHub Actions runs on pushes to `integration` and `agent-*`, and pull requests targeting `main`. With Node.js 22 it runs `npm ci`, lint, type checking, tests, and a production build. It has read-only repository permission, uses no secrets, and cancels superseded runs for the same ref.

For remote-only work, use feature branches and pull requests. Connect the private repository to Vercel, set `integration` as a shared preview branch if desired, and set `NEXT_PUBLIC_SITE_URL` only in production. A green GitHub build does not imply that a Vercel project or production domain is configured.

## Fixtures

- `/fixtures/good`: Northstar Supply's Meridian Field Pack, with aligned visible facts, Product JSON-LD, Open Graph product tags, policies, and an explicit cart form.
- `/fixtures/broken`: Fogline Goods' Drift Shell, with ambiguous containers, contradictory stock copy, and deliberately missing commerce semantics.
- `/fixtures/broken?regressed=1`: removes one additional visible fact for rescan comparison; it cannot change execution trust.
- `POST /fixtures/cart`: accepts only the fixed Northstar line and returns deterministic JSON. `GET` returns `405`; no state or payment exists.

Fixtures are test surfaces, not production storefront examples.

## Testing and security

- Keep engine tests deterministic; use embedded fixture HTML where practical.
- Run live fixture smoke tests after deployment through the same fetch/parser path used externally.
- Never weaken SSRF checks for a fixture or preview URL. Derive owned-fixture status from request origin plus an exact path allowlist.
- Test malformed JSON-LD, conflicts, redirects, timeouts, oversized responses, and partial coverage.
- Treat evidence, URL components, and upstream errors as untrusted text.
- Do not add external mutation, credentials, cookies, browser execution, or payment behavior without a separately reviewed trust model.

Share security reports privately with the repository owner rather than posting exploit details publicly.

## Roadmap

Possible follow-ons include verified-domain active cart tests, durable opt-in storage, scheduled rescans and regression alerts, multi-product sampling, headless-rendered comparison, richer white labeling, team accounts, and billing. These are roadmap items, not current capabilities.

## Disclaimer

Scores summarize bounded evidence from one moment. They may be incomplete or stale and do not guarantee discoverability, accessibility, conversion, transaction success, platform compatibility, or compliance. Obtain authorization before auditing a site and independently verify recommendations before deploying them.
