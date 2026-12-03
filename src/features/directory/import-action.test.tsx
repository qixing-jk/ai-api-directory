import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicDirectorySiteDto } from "~/contracts/public/directory";
import en from "~/messages/en.json";
import { directoryTestIds as ids } from "~/components/directory/test-ids";
import { DirectoryImportAction } from "./import-action";

const site: PublicDirectorySiteDto = {
  slug: "groq",
  name: "Groq",
  summary: "Public inference API",
  siteCategory: "inference_platform",
  homepageUrl: "https://groq.com",
  consoleUrl: "https://console.groq.com",
  apiBaseUrl: "https://api.groq.com/openai/v1",
  updatedAt: "2026-12-01T00:00:00.000Z",
  verificationStatus: "official_docs",
  allApiHub: {
    siteType: "unknown",
    supportStatus: "bookmark_only",
    defaultAuthType: "none",
  },
};

function flags(overrides = {}) {
  return {
    schemaVersion: "1",
    updatedAt: new Date().toISOString(),
    ttlSeconds: 300,
    minExtensionVersion: "3.0.0",
    notice: null,
    directoryImportEnabled: true,
    directoryWebBridgeEnabled: true,
    observationContributionEnabled: false,
    ...overrides,
  };
}
async function mount() {
  let result: ReturnType<typeof render>;
  await act(async () => {
    result = render(
      <NextIntlClientProvider locale="en" messages={en}>
        <DirectoryImportAction site={site} json='{"sites":[]}' />
      </NextIntlClientProvider>,
    );
  });
  return result!;
}
async function acknowledge(
  requestId: string,
  overrides = {},
  origin = window.location.origin,
  source: MessageEventSource = window,
) {
  await act(async () => {
    fireEvent(
      window,
      new MessageEvent("message", {
        origin,
        source,
        data: {
          type: "ALL_API_HUB_DIRECTORY_IMPORT_ACK",
          requestId,
          schemaVersion: "1",
          extensionVersion: "3.2.0",
          status: "accepted",
          ...overrides,
        },
      }),
    );
  });
}

describe("directory extension import action", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => ({
        ok: true,
        json: async () => flags(),
      })),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("sends only public site data to this origin and reports ACK as confirmation opened", async () => {
    const post = vi.spyOn(window, "postMessage").mockImplementation(() => {});
    await mount();
    await act(async () => {
      fireEvent.click(screen.getByTestId(ids.bridgeImport));
    });
    expect(post).toHaveBeenCalledWith(
      {
        type: "ALL_API_HUB_DIRECTORY_IMPORT_REQUEST",
        schemaVersion: "1",
        requestId: expect.any(String),
        site,
      },
      window.location.origin,
    );
    const request = post.mock.calls[0][0];
    await acknowledge(request.requestId);
    expect(screen.getByTestId(ids.bridgeStatus)).toHaveTextContent(
      "Confirmation opened in All API Hub",
    );
    expect(screen.getByTestId(ids.bridgeStatus)).not.toHaveTextContent(
      "imported",
    );
  });

  it("shows installation guidance after 800ms without a valid ACK", async () => {
    vi.spyOn(window, "postMessage").mockImplementation(() => {});
    await mount();
    await act(async () => {
      fireEvent.click(screen.getByTestId(ids.bridgeImport));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(800);
    });
    expect(screen.getByTestId(ids.installGuide)).toBeVisible();
    expect(screen.getByTestId(ids.install)).toHaveAttribute(
      "href",
      "https://chromewebstore.google.com/detail/lapnciffpekdengooeolaienkeoilfeo",
    );
  });

  it.each([
    { directoryWebBridgeEnabled: false },
    { directoryImportEnabled: false },
    { updatedAt: "2000-01-01T00:00:00.000Z" },
    { schemaVersion: "unsupported" },
  ])(
    "keeps the bridge closed for disabled or invalid flags: %j",
    async (overrides) => {
      vi.mocked(fetch).mockResolvedValue({
        ok: true,
        json: async () => flags(overrides),
      } as Response);
      const post = vi.spyOn(window, "postMessage");
      await mount();
      expect(screen.getByTestId(ids.bridgeImport)).toBeDisabled();
      expect(post).not.toHaveBeenCalled();
      expect(screen.queryByTestId(ids.checkBridge)).not.toBeInTheDocument();
      expect(screen.getByTestId(ids.bridgeStatus)).toHaveTextContent(
        "Web one-click import is not yet open. You can still copy or download the site JSON below to import offline in All API Hub.",
      );
      expect(screen.queryByTestId(ids.installGuide)).not.toBeInTheDocument();
      expect(screen.getByTestId(ids.advanced)).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      expect(screen.getByTestId(ids.downloadJson)).toBeVisible();
    },
  );

  it("rechecks remote flags on click so a newly killed bridge sends nothing", async () => {
    const post = vi.spyOn(window, "postMessage");
    await mount();
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => flags({ directoryWebBridgeEnabled: false }),
    } as Response);
    await act(async () => {
      fireEvent.click(screen.getByTestId(ids.bridgeImport));
    });
    expect(post).not.toHaveBeenCalled();
    expect(screen.getByTestId(ids.bridgeImport)).toBeDisabled();
  });

  it("ignores a wrong source, origin, request, schema or unverified extension version", async () => {
    const post = vi.spyOn(window, "postMessage").mockImplementation(() => {});
    await mount();
    await act(async () => {
      fireEvent.click(screen.getByTestId(ids.bridgeImport));
    });
    const requestId = post.mock.calls[0][0].requestId;
    await acknowledge("different-request");
    await acknowledge(requestId, {}, "https://other.example");
    await acknowledge(requestId, {}, window.location.origin, {} as Window);
    await acknowledge(requestId, { schemaVersion: "2" });
    await acknowledge(requestId, { extensionVersion: undefined });
    expect(screen.getByTestId(ids.bridgeStatus)).not.toHaveTextContent(
      "Confirmation opened",
    );
    await acknowledge(requestId, { extensionVersion: "2.0.0" });
    expect(screen.getByTestId(ids.bridgeStatus)).toHaveTextContent(
      "could not open confirmation",
    );
  });

  it("shows rejected ACK safely and ignores late accepted replies", async () => {
    const post = vi.spyOn(window, "postMessage").mockImplementation(() => {});
    await mount();
    await act(async () => {
      fireEvent.click(screen.getByTestId(ids.bridgeImport));
    });
    const requestId = post.mock.calls[0][0].requestId;
    await acknowledge(requestId, { status: "rejected" });
    await acknowledge(requestId);
    expect(screen.getByTestId(ids.bridgeStatus)).toHaveTextContent(
      "could not open confirmation",
    );
  });

  it("fails closed for a flags network error and can recover on a manual recheck", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(
      new Error("internal network details"),
    );
    await mount();
    expect(screen.getByTestId(ids.bridgeImport)).toBeEnabled();
    expect(screen.getByTestId(ids.bridgeStatus)).toHaveAttribute(
      "data-state",
      "unavailable",
    );
    expect(
      screen.queryByText("internal network details"),
    ).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByTestId(ids.checkBridge));
    });
    expect(screen.getByTestId(ids.bridgeImport)).toBeEnabled();
  });

  it("does not accept a response after the flags expire during the handshake", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () =>
        flags({
          ttlSeconds: 1,
          updatedAt: new Date(Date.now() - 500).toISOString(),
        }),
    } as Response);
    const post = vi.spyOn(window, "postMessage").mockImplementation(() => {});
    await mount();
    await act(async () => {
      fireEvent.click(screen.getByTestId(ids.bridgeImport));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    await acknowledge(post.mock.calls[0][0].requestId);
    expect(screen.getByTestId(ids.bridgeStatus)).toHaveTextContent(
      "could not open confirmation",
    );
  });

  it("ignores an ACK after unmounting the import action", async () => {
    const post = vi.spyOn(window, "postMessage").mockImplementation(() => {});
    const { unmount } = await mount();
    await act(async () => {
      fireEvent.click(screen.getByTestId(ids.bridgeImport));
    });
    unmount();
    await acknowledge(post.mock.calls[0][0].requestId);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(800);
    });
    expect(screen.queryByTestId(ids.bridgeStatus)).not.toBeInTheDocument();
  });
});
