import type { ReactNode } from "react";

export type JsonLd = Record<string, unknown>;

export function JsonLdScript({ data }: { data: JsonLd }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, "\\u003c"),
      }}
    />
  );
}

export function PublicPage({
  data,
  children,
}: {
  data: JsonLd;
  children: ReactNode;
}) {
  return (
    <>
      <JsonLdScript data={data} />
      {children}
    </>
  );
}

export function buildItemList(items: JsonLd[], url: string): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    url,
    numberOfItems: items.length,
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      item,
    })),
  };
}

export function buildWebPage(input: {
  name: string;
  description: string;
  url: string;
  breadcrumbs: Array<{ name: string; url: string }>;
  mainEntity?: JsonLd;
}): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: input.name,
    description: input.description,
    url: input.url,
    breadcrumb: {
      "@type": "BreadcrumbList",
      itemListElement: input.breadcrumbs.map((item, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: item.name,
        item: item.url,
      })),
    },
    ...(input.mainEntity ? { mainEntity: input.mainEntity } : {}),
  };
}

type PriceDirection = "input" | "output";

export function buildModelPriceList(input: {
  url: string;
  formatOfferName: (values: { direction: PriceDirection; model: string; site: string }) => string;
  formatOfferUnit: (direction: PriceDirection) => string;
  offers: Array<{
    site: string;
    model: string;
    siteUrl: string;
    currency?: string;
    inputPer1M?: number;
    outputPer1M?: number;
  }>;
}): JsonLd {
  return buildItemList(
    input.offers.flatMap((offer) =>
      ([
        ["input", offer.inputPer1M],
        ["output", offer.outputPer1M],
      ] as const).flatMap(([direction, amount]) =>
        amount === undefined || !offer.currency
          ? []
          : [{
              "@type": "Offer",
              name: input.formatOfferName({ direction, model: offer.model, site: offer.site }),
              url: offer.siteUrl,
              itemOffered: { "@type": "Service", name: offer.model },
              priceSpecification: {
                "@type": "UnitPriceSpecification",
                price: amount,
                priceCurrency: offer.currency,
                unitText: input.formatOfferUnit(direction),
              },
            }],
      ),
    ),
    input.url,
  );
}
