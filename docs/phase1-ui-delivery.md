# Phase 1 public frontend — 2026-12-01

Built on the backend delivery at `8a1f3cd`. This change adds the public directory
and All API Hub handoff UI; it does not deploy the site or publish a PR.

## Browse and export

- `/zh-cn` and `/en` render the same validated public reader used by
  `GET /api/directory`, containing OpenAI, Anthropic, Google Gemini, OpenRouter,
  DeepSeek, SiliconFlow, Groq, and Together AI.
- Submit search and category / All API Hub filters together. Their URL keys are
  `q`, `type`, and `hub`; reload and browser back retain the selected filters.
  Search covers names, slugs, and public homepage URLs. Active filters can be
  removed individually; empty results offer a complete reset.
- Business categories follow the delivered API vocabulary, including inference
  platforms. All initial entries remain `bookmark_only` and `official_docs`.
  API protocol compatibility does not imply extension account management support.
- Directory export always downloads the full published snapshot, independently
  of the current display filters. Single-site export uses the same versioned
  `{ schemaVersion, generatedAt, sites }` contract with one site.
- Details preserve full homepage, console and API paths, expose the reviewed
  official source links, and distinguish a curation date from a live API test.
  Summaries and all UI messages are explicitly supplied in both locales.
- Missing model/pricing data, initial empty data, safe error recovery, and
  unpublished-slug recovery are explicit. Detail metadata and sitemap entries
  use shared SEO helpers and the existing locale discovery registry.

## All API Hub interaction

The primary action opens extension confirmation. Directory rows use an in-place
dialog; details use the side panel. Raw JSON stays under **Advanced / offline
manual import**, with a second disclosure for its inspectable payload. Copy
failure exposes and selects a manual text field; downloads remain available.
Installation links come from the [All API Hub official README](https://github.com/qixing-jk/all-api-hub/blob/main/README.md).

The web bridge is off by default. The browser checks `/api/directory/flags` with
no credentials or cache and refreshes again at every attempted handoff. Both
`directoryImportEnabled` and `directoryWebBridgeEnabled` must be enabled;
malformed, expired, future-dated, failed or timed-out configuration closes the
bridge. The request is sent only to the current window origin:

```ts
{
  type: "ALL_API_HUB_DIRECTORY_IMPORT_REQUEST",
  requestId: string,
  schemaVersion: "1",
  site: PublicDirectorySiteDto
}
```

The extension reply contract is:

```ts
{
  type: "ALL_API_HUB_DIRECTORY_IMPORT_ACK",
  requestId: string,
  schemaVersion: "1",
  extensionVersion: string,
  status: "accepted" | "rejected"
}
```

The browser verifies same-window source, same origin, exact request ID and schema,
stable extension version, flags freshness, and the configured minimum version.
An accepted ACK means **confirmation opened**, not import completed. A rejected
or incompatible ACK shows recovery guidance. After 800 ms without a valid ACK,
installation guidance appears. Listeners and timers are removed on completion,
cancellation and unmount; late ACKs cannot change the settled outcome.

The extension remains responsible for origin permissions, runtime flags, adapter
validation, user confirmation and local storage. The page sends only validated
public site data. Local JSON copy/download remains available when the bridge is
closed, as explicitly required for this phase. No observation upload is added.

## Local validation

Tests were added and run red before implementation at the public component and
browser seams. Observed failures included no directory rows, missing filters and
downloads, absent detail/bridge controls, incorrect dynamic locale navigation,
and the wrong locale in unknown-site recovery. Implementation was followed by
focused green runs.

Final checks on 2026-12-01:

- `pnpm validate`: passed; ESLint, **34 Vitest files / 247 tests**, TypeScript,
  and the Next.js production build all passed. This adds 21 tests over the
  backend baseline. Two earlier builds failed downloading existing Geist Mono
  font files from Google; the unchanged font configuration passed on retry.
- `pnpm test:e2e --workers=2`: **11 passed in 10.8 seconds**, including all ten
  new directory scenarios and the existing locale/theme workflow. The initial
  unrestricted parallel run passed the ten directory scenarios but one browser
  process timed out during launch, before its test executed. The final run
  limited local concurrency without changing the project configuration.
- A running production preview was inspected in Orca at
  **http://localhost:3110/zh-cn** and **http://localhost:3110/en**. It is retained
  in the `Directory Phase 1 preview :3110` terminal. To start it again after a
  production build, run
  `pnpm exec cross-env SITE_URL=http://localhost:3110 next start --hostname 127.0.0.1 --port 3110`.
- Desktop light/dark, 390px mobile detail, closed import state, and empty search
  recovery were visually inspected. Full API paths remain visible and the
  mobile pages have no horizontal overflow. Clipboard rejection and safe data
  error recovery are covered by component tests; browser ACKs are simulated.

Retained local evidence, excluded from Git, is under `playwright-report/phase1-ui/`:
`validate.log`, `build-retry.log`, `e2e.log`, `e2e-first-run.log`,
`directory-dark.png`, `detail-dark.png`, `detail-light.png`, `detail-mobile.png`,
and `empty-light.png`.

## Scope of evidence

Browser bridge tests emulate extension ACKs to verify the webpage contract.
They do not establish that a released extension version implements directory
import, nor prove a real extension save. No provider credentials, authenticated
model calls, account synchronization, deployment, push, or PR are part of this
delivery. Installation does not override disabled remote flags.
