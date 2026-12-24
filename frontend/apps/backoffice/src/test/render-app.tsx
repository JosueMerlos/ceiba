import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode, Fragment } from "react";
import { App } from "../app/app";
import { createApp } from "../app/create-app";
import { API } from "./platform-backend";

/** Mounts the whole back-office (providers, router) at the given path; a missing translation key throws. */
export async function renderApp({
  route = "/",
  strict = false,
}: { route?: string; strict?: boolean } = {}) {
  const app = await createApp({
    apiBaseUrl: API,
    history: { type: "memory", initialEntries: [route] },
    retry: false,
    onMissingKey: "throw",
  });
  const user = userEvent.setup();
  const Wrapper = strict ? StrictMode : Fragment;
  const view = render(
    <Wrapper>
      <App app={app} />
    </Wrapper>,
  );
  return { app, user, ...view };
}
