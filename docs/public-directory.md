# Public directory API (Phase 1)

The directory is a reviewed, repository-managed snapshot of public services.
It is independent of the synthetic observation import fixtures and the existing
locale-specific `publicProjectionDtoSchema`, which remains unchanged. It does
not require a database or provider credentials. The [public frontend](phase1-ui-delivery.md)
uses this same reader for browsing and exporting, and offers a gated webpage
handoff to All API Hub. Extension-side saving and observation submission are
separate responsibilities.

## Read and export

`GET /api/directory` returns `application/json`:

```json
{
  "schemaVersion": "1",
  "generatedAt": "2026-12-01T12:00:00.000Z",
  "sites": [
    {
      "slug": "openrouter",
      "name": "OpenRouter",
      "summary": "A unified API for accessing models from multiple providers.",
      "siteCategory": "api_aggregator",
      "homepageUrl": "https://openrouter.ai",
      "consoleUrl": "https://openrouter.ai/activity",
      "apiBaseUrl": "https://openrouter.ai/api/v1",
      "verificationStatus": "official_docs",
      "updatedAt": "2026-12-01T00:00:00.000Z",
      "allApiHub": {
        "siteType": "openrouter",
        "supportStatus": "bookmark_only",
        "defaultAuthType": "none"
      }
    }
  ]
}
```

Optional, case-sensitive `slug` and `category` filters combine with AND. For example:

- `/api/directory?slug=openai`
- `/api/directory?category=inference_platform`
- `/api/directory?slug=openrouter&category=api_aggregator`

An unknown, well-formed slug or a mismatched combination returns `200` with
`sites: []`. Empty, malformed, duplicate, or unknown query parameters return
`400 {"error":"invalid_directory_query"}`. Source loading or validation failure
returns `503 {"error":"directory_unavailable"}` without source details.
Successful and error responses use `Cache-Control: no-store` and public,
credential-free CORS (`Access-Control-Allow-Origin: *`). Only GET/HEAD are for
consumption; Next.js rejects unsupported mutation methods. No API key is needed.

`generatedAt` is the snapshot response time; each site's `updatedAt` is its
curation revision time. All fields are required. URLs require HTTPS and reject
credentials, query strings, fragments, private hosts, unsafe paths, and reserved
example/test domains. API path prefixes survive normalization; only trailing
slashes are removed. Consumers must append endpoint paths to `apiBaseUrl`, not
replace it with its origin. An API base URL alone does not describe its protocol:
Anthropic uses its native Messages API, while Gemini here uses the documented
OpenAI compatibility endpoint.

`siteCategory` is a business classification: `model_provider`,
`inference_platform`, `api_aggregator`, or `api_gateway`. It is not an All API Hub
adapter. `allApiHub.siteType` is a case-sensitive adapter identifier (`unknown`
when unverified); `supportStatus` is one of `full_account`, `bookmark_only`,
`managed_site`, or `unknown`. `defaultAuthType` uses All API Hub's `access_token`,
`cookie`, or `none` vocabulary and concerns extension account setup, not model
API authentication. A bookmark with `none` does not imply an unauthenticated API.

All eight initial entries deliberately advertise `bookmark_only` / `none`.
OpenRouter carries its known `openrouter` identifier; the other entries use
`unknown`. This snapshot does not assert account synchronization or management
support. An OpenAI-compatible model API does not prove One API/New API account
API compatibility. Consumers must also enforce their own adapter allowlist and
permissions before creating accounts or managed-site configurations.

## Reviewed initial data

Official documentation was retrieved on **2026-12-01**. Descriptions are short
editorial summaries in English, not locale fallbacks. `official_docs` means the
public documentation was reviewed; no authenticated model calls or billing
checks were performed. The contract also recognizes `unverified` and
`connectivity_tested`, neither of which is used by this initial snapshot.
No prices, API keys, account IDs, or raw provider responses are included.

| Slug / service | Category | API base URL | Official evidence |
| --- | --- | --- | --- |
| `openai` / OpenAI | `model_provider` | `https://api.openai.com/v1` | [API reference](https://developers.openai.com/api/reference/overview) |
| `anthropic` / Anthropic | `model_provider` | `https://api.anthropic.com/v1` | [API overview](https://platform.claude.com/docs/en/api/overview) |
| `google-gemini` / Google Gemini | `model_provider` | `https://generativelanguage.googleapis.com/v1beta/openai` | [OpenAI compatibility](https://ai.google.dev/gemini-api/docs/openai) |
| `openrouter` / OpenRouter | `api_aggregator` | `https://openrouter.ai/api/v1` | [Quickstart](https://openrouter.ai/docs/quickstart) |
| `deepseek` / DeepSeek | `model_provider` | `https://api.deepseek.com` | [First API call](https://api-docs.deepseek.com/) |
| `siliconflow` / SiliconFlow | `inference_platform` | `https://api.siliconflow.cn/v1` | [China platform quickstart](https://docs.siliconflow.cn/docs/userguide/quickstart) |
| `groq` / Groq | `inference_platform` | `https://api.groq.com/openai/v1` | [OpenAI compatibility](https://console.groq.com/docs/openai) |
| `together-ai` / Together AI | `inference_platform` | `https://api.together.ai/v1` | [OpenAI compatibility](https://docs.together.ai/docs/inference/openai-compatibility) |

SiliconFlow explicitly names the China platform so regional consoles and API
hosts are not mixed. DeepSeek's documented base currently has no `/v1` prefix;
the service preserves it as documented.

## Gateway structure references

These official open-source projects describe deployment structures, not a
single hosted provider. They are reference material, not entries in `sites[]`;
no invented live endpoint or synthetic host is exported.

| Project | Publicly documented structure | Publication requirement |
| --- | --- | --- |
| [One API](https://github.com/songquanpeng/one-api) | Its [relay router](https://github.com/songquanpeng/one-api/blob/main/router/relay.go) groups model requests under `/v1`, including `/chat/completions`; the project documents separate system access tokens for management APIs. | Verify the specific operator, public console and deployment prefix before assigning `one-api` or claiming full account support. |
| [New API](https://github.com/QuantumNous/new-api) | The official README documents `/v1/chat/completions`, `/v1/responses`, `/v1/messages`, and Gemini `/v1beta` routes plus a web console. | Preserve the deployment's actual protocol prefix; validate its account adapter independently before using `new-api`. |
| [Sub2API](https://github.com/Wei-Shaw/sub2api) | The official README documents `/v1/messages`, `/v1/responses`, `/v1/chat/completions`, and deployment-specific prefixes such as `/antigravity`. | Inspect the actual deployment and authentication; `sub2api` alone cannot establish full account or managed-site support. |

## Publication boundary

`src/server/directory/curated.ts` owns the initial records and evidence URLs.
Only `published` records enter the public DTO. Drafts and withdrawn records
remain excluded. The reader validates the entire published snapshot using Zod
before filtering, rejects duplicate slugs and synthetic records, and returns
detached DTOs. Source references and publication bookkeeping stay server-side.

To update the snapshot, review official documentation, revise the explicit
record and its `updatedAt`, retain evidence links, and run `pnpm validate`.
Publishing a curated record is a repository review/release action; this API
does not publish observation candidates or replace the future database-backed
editorial workflow. Do not import `src/contracts/import/fixtures/development.ts`
into the public source. `Synthetic Relay` is explicitly rejected, in addition
to the reserved-domain URL guard.

## Remote capability controls

`GET /api/directory/flags` returns a separately versioned object:

```json
{
  "schemaVersion": "1",
  "updatedAt": "2026-12-01T12:00:00.000Z",
  "ttlSeconds": 300,
  "directoryImportEnabled": false,
  "directoryWebBridgeEnabled": false,
  "observationContributionEnabled": false,
  "minExtensionVersion": null,
  "notice": null
}
```

Each capability is independent. All default to false. The directory's read-only
JSON remains available when these future extension integration capabilities
are off. Flags grant no authentication, consent, or permission themselves.

Server operators configure `DIRECTORY_FEATURE_FLAGS` as a JSON object with any
of the six configurable fields above (the three booleans, TTL, minimum version,
and notice). Omitted fields use safe defaults. `schemaVersion` and `updatedAt`
are server-owned and cannot be supplied in configuration. An example enabling
only import for a supported release is:

```dotenv
DIRECTORY_FEATURE_FLAGS={"directoryImportEnabled":true,"minExtensionVersion":"3.10.0","ttlSeconds":60}
DIRECTORY_KILL_SWITCH=false
```

Set `DIRECTORY_KILL_SWITCH=true` to override all three capabilities to false.
Unset or literal `false` releases the breaker; any other configured value,
including an empty value or typo, trips it. Missing configuration defaults off;
invalid JSON, wrong types, unexpected keys, or out-of-range values disable all
capabilities. The endpoint never returns the invalid configuration or error
details. `notice` is public plain text, 1–500 characters or null, and must not
contain private operational data. Render it as text, never HTML.

Configuration is read on every request, with `force-dynamic` and `no-store`.
`updatedAt` is the time this response was evaluated against runtime configuration,
not a database modification timestamp. TTL must be an integer from 1 to 3600
seconds (default 300). Update environment settings through the hosting control
plane; deployments that inject environment variables only at process startup
need a restart/redeployment for changes to reach the process. This phase adds
no unauthenticated flag-write API and no external configuration service.

Consumers can use `resolveDirectoryCapabilities` in
`src/domain/directory/feature-flags.ts` as the fail-closed reference policy:

1. Fetch from the trusted directory origin with credentials omitted. On network,
   non-2xx, or JSON parsing failure, pass `undefined` and disable all capabilities;
   do not keep an earlier enabled result after a failed refresh.
2. Validate the exact schema version and all required fields. No boolean coercion
   or partial remote payload defaults are allowed.
3. Re-evaluate freshness before every gated action. Expired responses, timestamps
   in the future, and invalid clocks disable everything, including at the exact
   TTL boundary. Do not extend expiry by storing a new local fetch timestamp.
4. Require a known stable extension version and enforce `minExtensionVersion`
   numerically. Versions have three or four integer components (0–65535), with no
   prerelease labels or leading zeros. Null means no version floor, not permission
   for an unidentified client.
5. Honor the individual resolved booleans and the extension's local consent,
   adapter, origin and permission checks. Refresh at least within the TTL.

A cached enabled response can remain usable until its TTL expires, so remote
shutdown propagation is bounded by consumer refresh/expiry rather than instant.
This repository supplies the contract and reference policy; wiring it into
All API Hub itself is a separate change.

## Validation

Focused tests exercise DTO completeness and URL paths, legacy projection
compatibility, fixture rejection, publication isolation, filtering, safe HTTP
errors, runtime configuration changes, kill-switch precedence, expiry, and
minimum extension versions. Run `pnpm validate` for lint, all unit tests,
TypeScript checking, and the production build check. No authenticated provider
request is part of this suite.
