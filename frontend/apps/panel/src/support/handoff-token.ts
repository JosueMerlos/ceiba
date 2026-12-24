/** Reads the one-use code from `#…` and removes it from the address bar and the history entry. */
export function takeHandoffToken(
  location: Pick<Location, "pathname" | "hash">,
  history: Pick<History, "replaceState">,
): string | undefined {
  const token = location.hash.slice(1);
  if (!token) return undefined;
  history.replaceState(null, "", location.pathname);
  return token;
}
