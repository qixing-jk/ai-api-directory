import { publicJson } from "~/server/http/public-json";
import { readPublishedDirectorySource } from "./published-source";
import { directoryQuerySchema, readPublicDirectory } from "./read";

export function createDirectoryGetHandler(
  readSource: () => unknown = readPublishedDirectorySource,
) {
  return async function getDirectory(request: Request): Promise<Response> {
    const parameters = new URL(request.url).searchParams;
    const query = directoryQuerySchema.safeParse(
      Object.fromEntries(parameters),
    );
    const hasDuplicates = [...parameters.keys()].some(
      (key) => parameters.getAll(key).length > 1,
    );
    if (!query.success || hasDuplicates) {
      return publicJson({ error: "invalid_directory_query" }, 400);
    }
    try {
      return publicJson(readPublicDirectory(query.data, await readSource()));
    } catch {
      return publicJson({ error: "directory_unavailable" }, 503);
    }
  };
}
