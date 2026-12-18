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

/** The token of a signed appointment link, `/c/:slug/manage/:token`, or null on any other page. */
export function manageTokenFromPath(pathname: string): string | null {
  return /^\/c\/[^/]+\/manage\/([A-Za-z0-9_-]+)\/?$/.exec(pathname)?.[1] ?? null;
}

/** The company's booking page. */
export const bookingPath = (slug: string) => `/c/${encodeURIComponent(slug)}`;

/** The page of a signed appointment link. */
export const managePath = (slug: string, token: string) => `${bookingPath(slug)}/manage/${token}`;
