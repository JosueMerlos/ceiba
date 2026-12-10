/**
 * The company slug of `/c/:slug`, or null on the bare entry (no company chosen). A malformed escape (`%E0%A4`) is kept as
 * written: no company has it as a slug, so the lookup answers "not found" instead of the page crashing.
 */
export function slugFromPath(pathname: string): string | null {
  const match = /^\/c\/([^/]+)/.exec(pathname);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]!);
  } catch {
    return match[1]!;
  }
}
