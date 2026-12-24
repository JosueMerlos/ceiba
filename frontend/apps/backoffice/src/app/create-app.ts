import {
  createApiClient,
  createCsrfStore,
  createQueryClient,
  describeError,
  platformSessionKey,
} from "@ceiba/api-client";
import { createI18n, type CreateI18nOptions } from "@ceiba/i18n";
import { backoffice } from "@ceiba/i18n/locales/backoffice";
import { toast } from "@ceiba/ui";
import { createAppRouter, type History } from "./router";

interface CreateAppOptions {
  /** API origin. Empty = same origin (production, and development behind the proxy). */
  apiBaseUrl?: string;
  history?: History;
  /** `false` in tests: failed queries are not retried. */
  retry?: false;
  /** Tests: "throw", so painting a key that does not exist fails. */
  onMissingKey?: CreateI18nOptions["onMissingKey"];
}

/** Composes everything that lives for the browser session. A function, so each test mounts its own isolated app. */
export async function createApp({
  apiBaseUrl = "",
  history = { type: "browser" },
  retry,
  onMissingKey,
}: CreateAppOptions = {}) {
  // Every screen of this small app needs the namespace, so it ships in the startup JS.
  const i18n = await createI18n({ onMissingKey, bundled: { backoffice } });
  const apiClient = createApiClient({ baseUrl: apiBaseUrl, csrf: createCsrfStore() });
  const router = createAppRouter(history);
  const queryClient: ReturnType<typeof createQueryClient> = createQueryClient({
    retry,
    // Operator routes answer 404, not 401, without a session: this only covers a proxy or future route that does.
    onUnauthorized: () => {
      queryClient.setQueryData(platformSessionKey, null);
      void router.navigate("/login", { replace: true });
    },
    notify: (error) => toast.error(describeError(error, i18n.t)),
  });
  return { i18n, apiClient, queryClient, router };
}

export type BackofficeApp = Awaited<ReturnType<typeof createApp>>;
