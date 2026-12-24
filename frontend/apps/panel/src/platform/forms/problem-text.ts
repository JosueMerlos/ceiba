import { describeError, isApiError } from "@ceiba/api-client";

/** What to tell about a failed submit of a short form: the server's own words about its fields, if it gave any. */
export function problemText(error: unknown, translate: (...args: never[]) => unknown): string {
  if (isApiError(error) && error.status === 422 && error.errors.length)
    return error.errors.map(({ message }) => message).join(". ");
  return describeError(error, translate);
}
