import "server-only";
import { readDirectoryFeatureFlags } from "~/server/directory/feature-flags";
import { publicJson } from "~/server/http/public-json";
import { createObservationBatchSchema } from "~/contracts/import/observation";
import { observationStore } from "./runtime-store";
import { ObservationBatchConflictError } from "./store";
import {
  findSensitiveObservationField,
  observationSource,
} from "~/domain/observation/policy";
import { resolveDirectoryCapabilities } from "~/domain/directory/feature-flags";
import { ObservationBodyTooLargeError, readObservationBody } from "./request";

export function observationPreflight(): Response {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Cache-Control": "no-store",
    },
  });
}

export async function observationStatus(): Promise<Response> {
  try {
    return publicJson({
      contributionEnabled:
        readDirectoryFeatureFlags().observationContributionEnabled,
      ...(await observationStore().readCounts()),
    });
  } catch {
    return publicJson({ error: "observation_storage_unavailable" }, 503);
  }
}

export async function receiveObservations(request: Request): Promise<Response> {
  const flags = readDirectoryFeatureFlags();
  if (!flags.observationContributionEnabled) {
    return publicJson({ error: "observation_contribution_disabled" }, 503);
  }
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  ) {
    return publicJson({ error: "observation_json_required" }, 415);
  }
  let payload: unknown;
  try {
    payload = await readObservationBody(request);
  } catch (error) {
    if (error instanceof ObservationBodyTooLargeError) {
      return publicJson({ error: "observation_payload_too_large" }, 413);
    }
    return publicJson({ error: "invalid_observation_batch" }, 400);
  }
  if (findSensitiveObservationField(payload)) {
    return publicJson({ error: "sensitive_observation_payload" }, 400);
  }
  const options = {
    allowAllApiHubExtension: flags.observationContributionEnabled,
  };
  const parsed = createObservationBatchSchema(options).safeParse(payload);
  if (!parsed.success)
    return publicJson({ error: "invalid_observation_batch" }, 400);
  if (parsed.data.source !== observationSource.allApiHubExtension) {
    return publicJson({ error: "observation_source_not_allowed" }, 403);
  }
  if (
    !resolveDirectoryCapabilities(flags, {
      extensionVersion: parsed.data.producer.extensionVersion,
    }).observationContributionEnabled
  ) {
    return publicJson(
      { error: "observation_extension_version_not_allowed" },
      403,
    );
  }
  try {
    const receipt = await observationStore().appendBatch(parsed.data, options);
    return publicJson(receipt, receipt.status === "accepted" ? 201 : 200);
  } catch (error) {
    if (error instanceof ObservationBatchConflictError) {
      return publicJson({ error: "observation_batch_conflict" }, 409);
    }
    return publicJson({ error: "observation_storage_unavailable" }, 503);
  }
}
