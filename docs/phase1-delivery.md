# Phase 1 delivery — 2026-12-01

Implemented on branch `qixing-jk/dir-phase1` with no UI page changes, push, or PR.
The API contract, official source links, gateway structure references and
operator/consumer instructions are in [public-directory.md](public-directory.md).

## Delivered behavior

- The existing public projection DTO stays backward compatible. New strict site
  and export DTOs include all requested fields, separate business classification
  from All API Hub metadata, preserve API path prefixes, reject synthetic sites,
  and reject private fields, unsafe URLs and duplicate slugs.
- `GET /api/directory` reads and validates the curated published snapshot; it
  supports slug/category filters, excludes draft/withdrawn records, and returns
  safe JSON errors, credential-free CORS and no-store headers.
- `GET /api/directory/flags` reads server configuration per request. Capabilities
  default off; malformed configuration and the global kill switch disable all
  capabilities. The reference consumer policy additionally closes on invalid
  or expired responses and unsupported/unknown extension versions.
- Initial services: OpenAI, Anthropic, Google Gemini, OpenRouter, DeepSeek,
  SiliconFlow (China platform), Groq, Together AI. Each has official source
  evidence. One API, New API and Sub2API are documented as deployment structure
  references, not invented hosted services.

## Files

Modified:

- `.env.example`
- `README.md`
- `src/contracts/public/directory.ts`

Added:

- `docs/public-directory.md`
- `docs/phase1-delivery.md`
- `src/contracts/public/directory.test.ts`
- `src/contracts/public/feature-flags.ts`
- `src/contracts/public/feature-flags.test.ts`
- `src/contracts/shared/public-url.ts`
- `src/domain/directory/feature-flags.ts`
- `src/server/directory/curated.ts`
- `src/server/directory/read.ts`
- `src/server/directory/read.test.ts`
- `src/server/directory/http.ts`
- `src/server/directory/feature-flags.ts`
- `src/server/http/public-json.ts`
- `src/app/api/directory/route.ts`
- `src/app/api/directory/route.test.ts`
- `src/app/api/directory/flags/route.ts`
- `src/app/api/directory/flags/route.test.ts`

## Measured validation

TDD was performed incrementally at DTO, reader, consumer-policy and HTTP seams.
Observed failures included missing contracts/routes, synthetic records passing
validation, filters returning all sites, source failures escaping as exceptions,
expired/old-client flags remaining enabled, and server settings being ignored.
Each behavior was implemented and its focused tests rerun to green.

Final `pnpm validate` **passed (exit 0)** on 2026-12-01:

- ESLint passed.
- Vitest: **30 test files, 226 tests passed**, including **5 new files and 91 new
  tests**. The final full test run took 4.69 seconds.
- `tsc --noEmit` passed.
- `build:check` passed with Next.js 16.2.6; both new routes are dynamic.
- `git diff --cached --check` passed before commit.

Production HTTP smoke checks passed on the final local build using temporary
loopback servers, which were stopped after the checks:

- Full export, combined filtering and Groq's `/openai/v1` preservation.
- JSON/CORS/no-store headers, duplicate-filter 400, POST 405 and HEAD 200.
- Default closed flags, runtime environment configuration enabling only import,
  and the global breaker overriding all enabled capabilities.

Local evidence is retained outside Git in `test-results/phase1/validate.log`,
`test-results/phase1/http-smoke.log`, and the runnable
`test-results/phase1/http-smoke.mjs`. An intermediate validation attempt failed
while fetching the pre-existing Geist Google Font; the final unchanged build
configuration passed on retry. No font or UI behavior was changed.

## Limits and handoff

This is a reviewed curated source, not a database migration or admin publishing
UI. All initial services have `verificationStatus: official_docs`; authenticated
model/account operations and pricing were not tested. All initial All API Hub
entries use `bookmark_only` and `defaultAuthType: none`, so no unverified account
management support is advertised. The production directory contains no
Synthetic Relay fixture, prices or credentials.

Environment changes need the hosting platform's normal runtime update/restart
mechanism. Consumer flag caching can delay shutdown until refresh or expiry
(default TTL 300 seconds). The All API Hub application still needs to wire up
the supplied contract/reference policy and its local permission checks. This
task does not deploy the service or enable high-risk capabilities.
