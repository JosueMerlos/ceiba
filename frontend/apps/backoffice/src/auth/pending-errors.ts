import { isApiError } from "@ceiba/api-client";

/** What ends the pending session: it expired (404) or the second factor was enabled elsewhere (409). */
export const restartsSignIn = (error: unknown) =>
  isApiError(error) && (error.status === 404 || error.status === 409);
