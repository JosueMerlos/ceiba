import type { QueryClient } from "@tanstack/react-query";
import { isApiError } from "./api-error";
import { platformSessionKey } from "./platform";

/**
 * The operator API answers 404 without a session, with the code of a route that does not exist: a missing record says
 * `resource.not_found` instead. That answer means the session is gone, so the app goes to the sign-in.
 */
export async function platformCall<T>(queryClient: QueryClient, pending: Promise<T>): Promise<T> {
  try {
    return await pending;
  } catch (error) {
    if (isApiError(error) && error.status === 404 && error.code === "route.not_found") {
      queryClient.setQueryData(platformSessionKey, null);
    }
    throw error;
  }
}

// The contract declares X-CSRF-Token as required; the client middleware replaces it with the real token.
export const CSRF = { "X-CSRF-Token": "" };
