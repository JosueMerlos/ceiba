import * as Sentry from "@sentry/react";
import type { ErrorEvent } from "@sentry/react";

// Vite variables (set at build time). Without VITE_SENTRY_DSN Sentry stays inactive; in `test` mode too.
//   VITE_SENTRY_DSN          panel project DSN
//   VITE_SENTRY_ENVIRONMENT  Sentry environment (defaults to the Vite mode)
//   VITE_APP_RELEASE         deploy identifier (the same SHA as the backend's APP_RELEASE)
export interface SentryEnv {
  MODE: string;
  VITE_SENTRY_DSN?: string;
  VITE_SENTRY_ENVIRONMENT?: string;
  VITE_APP_RELEASE?: string;
}

// The token of an invitation link is a credential, wherever its path appears.
const INVITATION = /\/(invitacion|invitations)\/(?!\[token\])[^/?#\s"']+/g;
// So is the one of a password reset link, which travels in the fragment.
const RESET = /\/restablecer#[^\s"']+/g;
// An API key, whole: the panel shows it once. The short mask of a list is not one.
const API_KEY = /cb_(?:live|test)_[A-Za-z0-9]{32}/g;
const EMAIL = /[\w.+%-]+@[\w-]+(?:\.[\w-]+)+/g;

// No PII: no user, cookies, headers or query string (it may carry tokens); emails in messages are masked.
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const scrub = (text?: string) =>
    text
      ?.replace(EMAIL, "[email]")
      .replace(INVITATION, "/$1/[token]")
      .replace(RESET, "/restablecer")
      .replace(API_KEY, "[api-key]");

  if (event.message) event.message = scrub(event.message);
  event.exception?.values?.forEach((exception) => {
    exception.value = scrub(exception.value);
  });
  event.breadcrumbs?.forEach((crumb) => {
    crumb.message = scrub(crumb.message);
    // The raw console arguments travel beside the message.
    if (crumb.category === "console") delete crumb.data?.arguments;
    for (const key of ["url", "from", "to"]) {
      const value: unknown = crumb.data?.[key];
      if (typeof value === "string") crumb.data![key] = scrub(value);
    }
  });
  delete event.user;
  if (event.request)
    event.request = event.request.url ? { url: scrub(event.request.url.split("?")[0]) } : {};
  return event;
}

export function initSentry(env: SentryEnv = import.meta.env): boolean {
  if (env.MODE === "test" || !env.VITE_SENTRY_DSN) return false;

  Sentry.init({
    dsn: env.VITE_SENTRY_DSN,
    environment: env.VITE_SENTRY_ENVIRONMENT || env.MODE,
    release: env.VITE_APP_RELEASE,
    // No PII (Sentry 11 replaces sendDefaultPii with dataCollection): no user, cookies, headers, bodies or query.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
    beforeSend: scrubEvent,
  });
  return true;
}
