/** A whole percentage between 0 and 100 as the operator types it, or null when it is not one. */
export function parsePercent(text: string): number | null {
  const value = text.trim();
  return /^\d{1,3}$/.test(value) && Number(value) <= 100 ? Number(value) : null;
}
