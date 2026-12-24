import { isApiError } from "./api-error";

/** User-facing message. Decided by `code` (stable and translatable), never by the server's `message`. */
export function describeError(error: unknown, translate: (...args: never[]) => unknown): string {
  // Keys are dynamic (API codes), so the app's typed `t` is widened: this package does not depend on i18n.
  const t = translate as unknown as (key: string, options?: object) => string;
  if (!isApiError(error)) return t("errors:network");

  // Dynamic key (API code); `defaultValue` avoids the missing-key warning: absence is normal here.
  const byCode = t(`errors:code.${error.code}`, { defaultValue: "" });
  if (byCode) return byCode;
  if (error.status === 403) return t("errors:forbidden.description");
  if (error.status === 404) return t("errors:notFound.description");
  if (error.status === 409) return t("errors:conflict");
  return t("errors:generic");
}
