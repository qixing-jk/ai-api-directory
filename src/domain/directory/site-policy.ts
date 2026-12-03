export function isSyntheticDirectorySite(slug: string, name: string): boolean {
  return slug === "synthetic-relay" || /^synthetic\s+relay$/i.test(name.trim());
}
