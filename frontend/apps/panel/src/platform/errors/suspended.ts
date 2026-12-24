import { isApiError } from "@ceiba/api-client";

export const isSuspended = (error: unknown) =>
  isApiError(error) && error.code === "access.organization_suspended";
