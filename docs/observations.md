# Observation intake

`POST /api/observations` accepts explicitly consented, sanitized All API Hub
extension `ObservationBatch` payloads (schema `2026-05-26`). It commits candidates
and evidence for review. It does not publish sites, prices, risk claims, or public
projections, and it does not modify the extension to upload automatically.

## Enable and select storage

The existing remote capability configuration controls intake on every request:

```dotenv
DIRECTORY_FEATURE_FLAGS={"observationContributionEnabled":true,"minExtensionVersion":"3.10.0"}
DIRECTORY_KILL_SWITCH=false
```

Missing, invalid, or disabled configuration rejects POST before reading its body
with `503 {"error":"observation_contribution_disabled"}`. The global kill switch
overrides enabling. This uses the same configuration as `/api/directory/flags`;
hosting platforms that inject environment variables at startup require a restart
or redeployment to apply operator changes. There is no public flag-write API.

The enabled contribution flag is passed as `allowAllApiHubExtension` through the
contract, mapper, and store. Extension batches still require explicit consent and
a valid `producer.extensionVersion` satisfying the configured minimum. Other
sources (`curated_seed`, `admin_import`, `public_source_job`, `probe_job`) are
reserved for internal imports and receive 403 at this unauthenticated route;
they cannot claim trusted provenance over the public upload boundary.

| Configuration                                                                                    | Storage                                             |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| `DATABASE_URL` set, `OBSERVATION_STORE=auto` (default) or `postgres`                             | Real Postgres through Drizzle                       |
| No `DATABASE_URL`, Node development/test, `auto` or `local`                                      | Local files, explicitly labeled `local_development` |
| Production without `DATABASE_URL`, `postgres` without a URL, invalid mode, or `local` with a URL | 503; no fallback                                    |

For Postgres, apply migrations with `pnpm db:migrate` using the intended
`DATABASE_URL` before starting the application. Migration `0001_observation_intake`
adds `observation_batches` and `observation_candidates`. Batch metadata, consent,
content hash, summary, and all typed candidate/evidence entries commit in one
transaction. A failed candidate insert rolls back the whole batch. A configured
database failure never silently switches to local files. Restart the worker when
changing its database URL.

For local development, `pnpm dev` needs no database. The default store is
`.local/observations/` (Git-ignored); `OBSERVATION_LOCAL_DIR` selects a different
directory. Each accepted batch is a complete JSON file containing only validated
metadata and mapped candidates, published atomically with a hard link. Temporary
files are ignored by counts. Data survives restarts on that filesystem. This is
a development aid, not shared or production database storage; its directory must
support hard links and remain outside public/static assets.

## Request and response

Use `Content-Type: application/json` and omit credentials. `OPTIONS` permits
credential-free CORS for JSON POST. The route does not persist HTTP headers,
cookies, IP addresses, or raw request bodies. Contract validation rejects unknown
fields, sensitive field names, and credential patterns in string values,
including `sk-`, Bearer, Cookie, token assignments, JWT-like strings, and
percent-encoded variants. It checks the raw parsed input before URL normalization.
No heuristic can identify every arbitrary secret pasted into free text: producers
must send only the contract's public observation fields and never account data.

Bodies are limited to 256 KiB (including streamed requests without a length
header), 16 nesting levels, and 500 observations. Errors never include submitted
values, validation paths, database messages, or stack traces.

Example body to save as `observation.json`:

```json
{
  "schemaVersion": "2026-05-26",
  "source": "all_api_hub_extension",
  "batchId": "94c8577a-1464-4363-a6da-8ba8ece1ba25",
  "generatedAt": "2026-12-01T00:00:00.000Z",
  "producer": {
    "productName": "All API Hub",
    "extensionVersion": "3.10.0",
    "contractVersion": "2026-05-26"
  },
  "consent": {
    "state": "explicit",
    "version": "2026-05-26",
    "acceptedAt": "2026-12-01T00:00:00.000Z"
  },
  "observations": [
    {
      "kind": "site",
      "siteKey": "example-provider",
      "displayName": "Example Provider",
      "origin": "https://provider.example.com",
      "siteType": "unknown",
      "category": "unknown",
      "observedAt": "2026-12-01T00:00:00.000Z"
    }
  ]
}
```

```sh
curl -H "Content-Type: application/json" --data-binary @observation.json http://localhost:3000/api/observations
curl http://localhost:3000/api/observations
```

Use a fresh random `batchId` for each logical batch, preserving it for retries.
First acceptance returns 201 with `status: "accepted"`, the storage label, and
per-kind summary counts. An identical normalized retry returns 200 with
`status: "duplicate"` and does not add records. Reusing an ID for different content
returns `409 {"error":"observation_batch_conflict"}`. Batch IDs never enter public
directory responses. Candidate counts include probe/CLI evidence and risk review
items; `evidenceRecords` counts separately generated supporting records.

`GET /api/observations` is a minimal, uncached, read-only aggregate:

```json
{
  "contributionEnabled": true,
  "storage": "local_development",
  "batches": 1,
  "candidates": 1,
  "evidenceRecords": 1
}
```

It exposes no candidate payloads, IDs, producer names, or unpublished details.
Counts remain readable while intake is disabled; unavailable storage returns 503.

| Status | Error code                                                                    |
| ------ | ----------------------------------------------------------------------------- |
| 400    | `invalid_observation_batch`, `sensitive_observation_payload`                  |
| 403    | `observation_source_not_allowed`, `observation_extension_version_not_allowed` |
| 409    | `observation_batch_conflict`                                                  |
| 413    | `observation_payload_too_large`                                               |
| 415    | `observation_json_required`                                                   |
| 503    | `observation_contribution_disabled`, `observation_storage_unavailable`        |

This boundary records untrusted observations. Consent and producer version are
declarations, not authenticated identity. Production exposure still needs
operator-side rate/abuse controls; the application provides request bounds and
batch idempotency, not a distributed quota or contributor authentication system.

## Review and publish

Configure a server-only `ADMIN_REVIEW_TOKEN` and send it using the
`Authorization: Bearer <token>` request header. The entry admin shell uses the
same guard. `ADMIN_REVIEWER_ID` labels decisions made with that credential and
defaults to `admin-review-token`. Management API requests with a missing
credential or missing server configuration receive 401. An incorrect bearer
token receives 403. The API sends uncached responses.

- `GET /api/admin/observations` returns `batches` with their metadata, candidate
  and evidence entries, and review records. `stats.batches` and
  `stats.candidates` count `pending`, `approved`, and `rejected`. Generated
  supporting evidence is listed but excluded from candidate totals.
- `POST /api/admin/observations/<batchId>/decision` accepts JSON such as
  `{"decision":"approve","reason":"Confirmed the public URLs","publish":true}`
  or `{"decision":"reject","reason":"Unable to confirm the service"}`.
  A decision applies to the entire batch. Omit `publish` to approve privately.
  Repeat the same approval and reason with `publish: true` to publish later.
  Repeating a decision preserves the original reviewer and time. Changing its
  reason or reversing it returns 409. A missing batch returns 404. Ineligible
  publication returns 422 with the prior review and projection intact.

Publishing requires a public HTTPS origin and an API endpoint for new sites.
Reviewers verify the public site, endpoint, and any supplied `allApiHub` fields
against public sources before publishing. The optional `allApiHub` object on
a site observation uses the public directory vocabulary for `siteType`,
`supportStatus`, and `defaultAuthType`. Endpoints retain safe public paths.
Existing candidates that contain only an origin can preserve a published path
on the same origin. New sites use a bookmark-only default unless Hub metadata
was supplied. Existing sites retain their established Hub metadata when a
batch omits it. A changed API URL is unverified. Model, probe, pricing, and risk
entries remain available in the review record for future public-source and
aggregation rules.

Migration `0002_observation_review` adds review storage to existing batches.
Postgres commits the review and directory projection in one transaction. The
local development store uses numbered, atomic commits under `reviews/` inside
`OBSERVATION_LOCAL_DIR`. Both stores retain existing intake batches as pending.
The public API, pages, and sitemap use the validated projection over the
curated directory. The publication policy rejects reserved hosts and synthetic
fixtures. The contribution flag controls new intake independently of review.

## Verification

Run `pnpm validate`. Route tests exercise gate changes, consent/version policy,
privacy rejection without writes, invalid input, local persistence and concurrent
retries, storage selection, bounded bodies, and CORS. PostgreSQL tests run the
actual SQL migrations and Drizzle repository against PGlite, including complete
rollback on a forced candidate-write failure. PGlite is a test dependency; it is
not used by the runtime store. These tests do not establish external Postgres
connectivity, production hosting configuration, or extension-side upload behavior.
