import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../app/app";
import { createApp } from "../app/create-app";

/** Mounts the whole back-office (providers, router) at the given path; a missing translation key throws. */
export async function renderApp({ route = "/" }: { route?: string } = {}) {
  const app = await createApp({
    history: { type: "memory", initialEntries: [route] },
    onMissingKey: "throw",
  });
  const user = userEvent.setup();
  const view = render(<App app={app} />);
  return { app, user, ...view };
}
