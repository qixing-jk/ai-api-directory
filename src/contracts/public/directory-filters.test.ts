import { expect, it } from "vitest";
import { modelFilterQuery, siteFilterQuery } from "./directory-filters";

it("canonicalizes shareable site filters and preserves unrelated parameters", () => {
  const incoming = new URLSearchParams("utm=example&q=%20GPT%20&cap=vision,function_calling,bogus,tools&view=grid&type=legacy&price=free");
  const filters = siteFilterQuery.read(incoming);
  expect(filters).toMatchObject({ q: "GPT", cap: ["tools", "vision"], price: "free", type: "", view: "grid" });
  const normalized = siteFilterQuery.write(incoming, filters);
  expect([...normalized]).toEqual([["utm", "example"], ["q", "GPT"], ["price", "free"], ["cap", "tools,vision"]]);
});

it("accepts legacy capabilities and keeps an unavailable model family removable", () => {
  const incoming = new URLSearchParams({ q: "x".repeat(125), cap: "structured_outputs", family: "Former family", comparable: "true", ctx: "gte_1m", sort: "invalid" });
  expect(modelFilterQuery.read(incoming)).toEqual({
    q: "x".repeat(120), cap: ["structured_output"], family: "Former family", comparable: false,
    price: "", ctx: "gte_1m", sort: "sites_desc",
  });
});
