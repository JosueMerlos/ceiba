import { createI18n, type CreateI18nOptions } from "@ceiba/i18n";
import { backoffice } from "@ceiba/i18n/locales/backoffice";
import { createAppRouter, type History } from "./router";

interface CreateAppOptions {
  history?: History;
  /** Tests: "throw", so painting a key that does not exist fails. */
  onMissingKey?: CreateI18nOptions["onMissingKey"];
}

/** Composes everything that lives for the browser session. A function, so each test mounts its own isolated app. */
export async function createApp({
  history = { type: "browser" },
  onMissingKey,
}: CreateAppOptions = {}) {
  // Every screen of this small app needs the namespace, so it ships in the startup JS.
  const i18n = await createI18n({ onMissingKey, bundled: { backoffice } });
  const router = createAppRouter(history);
  return { i18n, router };
}

export type BackofficeApp = Awaited<ReturnType<typeof createApp>>;
