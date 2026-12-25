import { createBrowserRouter, createMemoryRouter, Navigate, type RouteObject } from "react-router";
import { LoginPage } from "../auth/login-page";
import { RequireStaffSession } from "../auth/require-staff-session";
import { OrganizationsPage } from "../organizations/organizations-page";
import { StaffShell } from "../shell/staff-shell";
import { NotFoundPage } from "../shell/status-pages";

export type History = { type: "browser" } | { type: "memory"; initialEntries: string[] };

const routes: RouteObject[] = [
  { path: "/login", element: <LoginPage /> },
  {
    element: <RequireStaffSession />,
    children: [
      {
        element: <StaffShell />,
        children: [
          { path: "/", element: <Navigate to="/organizaciones" replace /> },
          { path: "/organizaciones", element: <OrganizationsPage /> },
          {
            path: "/organizaciones/nueva",
            // A form the operator opens now and then: it does not travel with the startup JS.
            lazy: async () => ({
              Component: (await import("../organizations/new/new-organization-page"))
                .NewOrganizationPage,
            }),
          },
          {
            path: "/organizaciones/:id",
            // With its dialogs, the detail is the heaviest screen: only those who open one download it.
            lazy: async () => ({
              Component: (await import("../organizations/organization-page")).OrganizationPage,
            }),
          },
          {
            path: "/organizaciones/:id/soporte",
            lazy: async () => ({
              Component: (await import("../organizations/support-history-page")).SupportHistoryPage,
            }),
          },
          {
            path: "/metricas",
            // Charts and their texts travel only with these two screens.
            lazy: async () => ({
              Component: (await import("../metrics/metrics-page")).MetricsPage,
            }),
          },
          {
            path: "/metricas/:id",
            lazy: async () => ({
              Component: (await import("../metrics/business-metrics-page")).BusinessMetricsPage,
            }),
          },
          { path: "*", element: <NotFoundPage /> },
        ],
      },
    ],
  },
];

export function createAppRouter(history: History) {
  return history.type === "memory"
    ? createMemoryRouter(routes, { initialEntries: history.initialEntries })
    : createBrowserRouter(routes);
}
