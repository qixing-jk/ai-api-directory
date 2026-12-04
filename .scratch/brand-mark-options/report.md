# Directory site icon options

## Recommendation

Use an approved, self-hosted set of the published sites' official homepage favicons. At the current 19-site catalog size, the additional image set is small and can be served from the directory's own origin. That avoids sending each visitor's viewed provider domains to an icon vendor, keeps rendering independent of a vendor's uptime and rate limits, and gives the project control of caching and updates. The sampled sources include one unavailable favicon, so retain the existing site-name monogram as the fixed-size fallback.

Present each source icon inside a light neutral tile in both themes. This keeps multicolor and dark marks legible on dark surfaces. At 16 px, retain a simple fallback where the logo becomes unclear. Review each site's trademark and asset-use terms before shipping a copied icon set. This research pass records the image source but does not clear usage rights.

The third-party service direction saves asset collection and refresh work, but a runtime service adds a vendor request for each rendered domain, exposes catalog interest to that vendor, and can introduce rate limits or vendor outages. The Google S2 endpoint was sampled for the comparison. A public service SLA was not verified. The all-local monogram direction has the strongest rendering consistency, but does not show each site's recognizable logo.

## Previews

Each HTML file embeds its displayed imagery, styles, and scripts. It opens offline and makes no external requests. The buttons toggle light/dark theme and simulate three icon failures. Each row shows 40 px and 32 / 24 / 16 px examples.

| Direction | Preview | Chromium light | Chromium dark | Chromium failure |
| --- | --- | --- | --- | --- |
| First-party icons, self-hosted | `self-hosted.html` | `self-hosted-light.png` | `self-hosted-dark.png` | `self-hosted-failure.png` |
| Third-party favicon service | `service.html` | `service-light.png` | `service-dark.png` | `service-failure.png` |
| Local monogram and symbols | `monogram.html` | `monogram-light.png` | `monogram-dark.png` | `monogram-failure.png` |

Screenshots were captured with local Playwright 1.60 using Chromium 148.0.7778.96 at 1440 px wide and full-page height. Chromium reported 19 site rows and zero broken embedded images per preview. The simulated failure state replaces three marks with name initials while keeping the same box size. No external requests occurred while any preview was open.

## Source material

`sources.json` lists each of the 19 published records, the official homepage URL, the favicon URL declared by that homepage or the `/favicon.ico` fallback, its response status and MIME type. Eighteen first-party favicon requests succeeded. The SenseNova favicon request timed out and its preview uses the monogram fallback.

`sources-service.json` lists the Google S2 favicon endpoint queried for the same registrable domains. Eighteen service responses were obtained. SenseNova returned no response in the sample and uses the fallback. The third-party preview embeds the sampled responses and does not call the service when opened.

The 19-site set was checked against the `published` entries in `src/server/directory/curated.ts`. The self-hosted preview embeds official-homepage favicon response bytes. The monogram preview's locally drawn marks are design approximations, not supplied brand assets.
