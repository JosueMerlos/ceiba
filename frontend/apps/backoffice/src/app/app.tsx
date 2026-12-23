import { I18nextProvider } from "@ceiba/i18n";
import { RouterProvider } from "react-router";
import type { BackofficeApp } from "./create-app";

export function App({ app }: { app: BackofficeApp }) {
  return (
    <I18nextProvider i18n={app.i18n}>
      <RouterProvider router={app.router} />
    </I18nextProvider>
  );
}
