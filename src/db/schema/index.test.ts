import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as schema from "./index";

describe("database schema registry", () => {
  it("registers each domain table with its expected indexes and columns", () => {
    const tables = [
      schema.adminUsers,
      schema.adminRoles,
      schema.adminPermissions,
      schema.adminUserRoles,
      schema.adminRolePermissions,
      schema.sites,
      schema.siteEndpoints,
      schema.canonicalModels,
      schema.modelAliases,
      schema.modelRoutes,
      schema.verificationEvidence,
      schema.priceSnapshots,
      schema.siteCapabilitySignals,
      schema.riskSignals,
      schema.publishableVersions,
      schema.publishedProjectionRecords,
      schema.observationBatches,
      schema.observationCandidates,
      schema.observationQueueSearchTerms,
      schema.observationQueueStats,
    ];
    const configs = tables.map(getTableConfig);

    expect(configs.map(({ name }) => name)).toEqual([
      "admin_users",
      "admin_roles",
      "admin_permissions",
      "admin_user_roles",
      "admin_role_permissions",
      "sites",
      "site_endpoints",
      "canonical_models",
      "model_aliases",
      "model_routes",
      "verification_evidence",
      "price_snapshots",
      "site_capability_signals",
      "risk_signals",
      "publishable_versions",
      "published_projection_records",
      "observation_batches",
      "observation_candidates",
      "observation_queue_search_terms",
      "observation_queue_stats",
    ]);
    expect(configs.every(({ columns }) => columns.length > 0)).toBe(true);
    expect(configs.find(({ name }) => name === "sites")?.indexes).toHaveLength(1);
    expect(configs.find(({ name }) => name === "verification_evidence")?.indexes).toHaveLength(2);
    expect(configs.find(({ name }) => name === "observation_queue_search_terms")?.indexes).toHaveLength(1);
  });
});
