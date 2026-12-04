import { readDirectoryFeatureFlags } from "~/server/directory/feature-flags";
import { publicJson } from "~/server/http/public-json";

export const dynamic = "force-dynamic";

export function GET(): Response {
  return publicJson(readDirectoryFeatureFlags());
}
