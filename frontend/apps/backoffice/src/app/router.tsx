import { createBrowserRouter, createMemoryRouter, type RouteObject } from "react-router";
import { HomePage } from "../shell/home-page";
import { NotFoundPage } from "../shell/status-pages";

export type History = { type: "browser" } | { type: "memory"; initialEntries: string[] };

const routes: RouteObject[] = [
  { path: "/", element: <HomePage /> },
  { path: "*", element: <NotFoundPage /> },
];

export function createAppRouter(history: History) {
  return history.type === "memory"
    ? createMemoryRouter(routes, { initialEntries: history.initialEntries })
    : createBrowserRouter(routes);
}
