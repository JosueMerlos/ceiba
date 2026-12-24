import { createBrowserRouter, createMemoryRouter, type RouteObject } from "react-router";
import { LoginPage } from "../auth/login-page";
import { RequireStaffSession } from "../auth/require-staff-session";
import { HomePage } from "../shell/home-page";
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
          { path: "/", element: <HomePage /> },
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
