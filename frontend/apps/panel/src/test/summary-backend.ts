import type { components } from "@ceiba/api-client";
import { http, HttpResponse } from "msw";
import { API, ids } from "./fixtures";
import { server } from "./server";

export type Summary = components["schemas"]["AppointmentsSummary"];
type Figures = components["schemas"]["SummaryFigures"];

const CATALOG = `${API}/api/v1/organizations/:org/companies/:company/appointments`;

export const summaryFigures = (overrides: Partial<Figures> = {}): Figures => ({
  attended: 366,
  no_shows: 16,
  no_show_rate: 4.1,
  bookings: 420,
  online_bookings: 160,
  online_rate: 38,
  revenue: { amount_minor: 11_245_000, currency: "NIO" },
  ...overrides,
});

/** December 2026, seen on the 15th, for the whole company: the figures the canvas draws. */
export const summaryFixture = (overrides: Partial<Summary> = {}): Summary => ({
  period: {
    unit: "month",
    from: "2026-12-01",
    to: "2026-12-31",
    through: "2026-12-15",
    in_progress: true,
    time_zone: "America/Managua",
  },
  scope: {
    branch: null,
    branches: [
      { id: ids.branchA, name: "Sucursal Centro", active: true },
      { id: ids.branchA2, name: "Sucursal Altamira", active: true },
    ],
  },
  figures: summaryFigures(),
  comparison: {
    from: "2026-11-01",
    through: "2026-11-15",
    first_period: false,
    figures: summaryFigures({
      attended: 336,
      no_show_rate: 5.3,
      online_rate: 32,
      revenue: { amount_minor: 10_131_000, currency: "NIO" },
    }),
  },
  series: {
    unit: "day",
    buckets: Array.from({ length: 15 }, (_, index) => ({
      from: `2026-12-${String(index + 1).padStart(2, "0")}`,
      attended: index === 6 ? 0 : 20 + index,
    })),
  },
  top_services: [
    { id: "s1", name: "Corte clásico", attended: 148 },
    { id: "s2", name: "Corte y barba", attended: 97 },
  ],
  top_professionals: [{ id: "p1", name: "Don Efraín Blandón", attended: 121 }],
  branch_ranking: [
    { id: ids.branchA, name: "Sucursal Centro", attended: 205 },
    { id: ids.branchA2, name: "Sucursal Altamira", attended: 161 },
  ],
  today: null,
  ...overrides,
});

/** Answers both summary routes; `answer` sees the query and the branch of the route (null for the company's). */
export function summaryBackend(
  answer: (
    query: URLSearchParams,
    branchId: string | null,
  ) => Summary | Response | Promise<Summary> = () => summaryFixture(),
) {
  const respond = async (request: Request, branchId: string | null) => {
    const result = await answer(new URL(request.url).searchParams, branchId);
    return result instanceof Response ? result : HttpResponse.json({ data: result });
  };
  server.use(
    http.get(`${CATALOG}/summary`, ({ request }) => respond(request, null)),
    http.get(`${CATALOG}/branches/:branch/summary`, ({ request, params }) =>
      respond(request, String(params.branch)),
    ),
  );
}
