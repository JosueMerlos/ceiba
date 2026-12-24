import { createBrowserRouter, createMemoryRouter, type RouteObject } from "react-router";
import { lazyPage } from "../modules/lazy-page";
import { LoginPage } from "../platform/auth/login-page";
import { RequireSession } from "../platform/auth/require-session";
import { RouteError } from "../platform/errors/status-pages";
import { HomePage } from "../platform/shell/home-page";
import { ModuleRoutes, Workspace } from "../platform/shell/workspace";

export type History = { type: "browser" } | { type: "memory"; initialEntries: string[] };

export const pages: RouteObject[] = [
  { index: true, element: <HomePage /> },
  // Platform settings screen (not a business module): its own chunk, loaded on demand.
  {
    path: "settings/branding",
    element: lazyPage(() => import("../platform/branding/branding-page"), "BrandingPage", [
      "branding",
    ]),
  },
  // Customers belong to the platform, not to a module: they exist whatever modules the company has.
  {
    path: "customers",
    element: lazyPage(() => import("../platform/customers/customers-page"), "CustomersPage", [
      "customers",
    ]),
  },
  {
    path: "customers/import",
    element: lazyPage(() => import("../platform/imports/import-page"), "ImportPage", ["imports"]),
  },
  {
    path: "customers/:customerId",
    element: lazyPage(() => import("../platform/customers/customer-page"), "CustomerPage", [
      "customers",
    ]),
  },
  {
    path: "usuarios",
    element: lazyPage(() => import("../platform/users/users-page"), "UsersPage", ["team"]),
  },
  {
    path: "claves-de-api",
    element: lazyPage(() => import("../platform/api-keys/api-keys-page"), "ApiKeysPage", [
      "apiKeys",
    ]),
  },
  { path: "*", element: <ModuleRoutes /> },
];

function buildRoutes(children: RouteObject[]): RouteObject[] {
  return [
    { path: "/login", element: <LoginPage />, errorElement: <RouteError /> },
    // Public: whoever forgot the password cannot sign in.
    {
      path: "/restablecer",
      element: lazyPage(
        () => import("../platform/password-reset/new-password-page"),
        "NewPasswordPage",
        ["signIn", "invitation"],
      ),
      errorElement: <RouteError />,
    },
    {
      path: "/restablecer/solicitar",
      element: lazyPage(
        () => import("../platform/password-reset/request-page"),
        "RequestResetPage",
        ["signIn"],
      ),
      errorElement: <RouteError />,
    },
    // Public: the invitee may have no account yet.
    {
      path: "/invitacion/:token",
      element: lazyPage(() => import("../platform/invitation/invitation-page"), "InvitationPage", [
        "invitation",
      ]),
      errorElement: <RouteError />,
    },
    {
      path: "/",
      element: <RequireSession />,
      // A /me or session failure leaves no layout: the only option here is to log out.
      errorElement: <RouteError withLogout />,
      children: [
        {
          element: <Workspace />,
          children: [
            // A PAGE failure (403, 404, error) renders in place and keeps the navigation and selector.
            { errorElement: <RouteError />, children },
          ],
        },
      ],
    },
  ];
}

export function createAppRouter(history: History, children: RouteObject[] = pages) {
  const routes = buildRoutes(children);
  return history.type === "memory"
    ? createMemoryRouter(routes, { initialEntries: history.initialEntries })
    : createBrowserRouter(routes);
}

export type AppRouter = ReturnType<typeof createAppRouter>;
