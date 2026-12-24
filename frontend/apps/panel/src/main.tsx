import "./zod-csp";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/app";
import { createApp } from "./app/create-app";
import { takeHandoffToken } from "./support/handoff-token";
import "./styles.css";

// Support mode is a sibling app under its own path. Its one-use code comes in the fragment: it is taken out of the
// address before anything else runs, so no error report can carry it.
const { pathname } = window.location;
const inSupport = pathname === "/soporte" || pathname.startsWith("/soporte/");
const handoff = inSupport ? takeHandoffToken(window.location, window.history) : undefined;

// Sentry loads separately (own chunk) and only with a DSN, so it does not weigh on startup. Errors before it loads
// (milliseconds) go unreported; that is the price of not loading ~100 KiB before painting the login.
if (import.meta.env.VITE_SENTRY_DSN) void import("./sentry").then(({ initSentry }) => initSentry());

const root = createRoot(document.getElementById("root")!);
if (inSupport) {
  const [{ createSupportApp }, { SupportApp }] = await Promise.all([
    import("./support/create-support-app"),
    import("./support/support-app"),
  ]);
  const app = await createSupportApp({ path: pathname, token: handoff });
  root.render(
    <StrictMode>
      <SupportApp app={app} />
    </StrictMode>,
  );
} else {
  const app = await createApp();
  root.render(
    <StrictMode>
      <App app={app} />
    </StrictMode>,
  );
}
