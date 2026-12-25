import { http, HttpResponse } from "msw";
import { ORG_ID, organizationsBackend } from "./organizations-backend";
import { API } from "./platform-backend";
import { server } from "./server";

const PLATFORM = `${API}/api/v1/platform`;

export const figures = (over: object = {}) => ({
  finished: 200,
  no_shows: 18,
  no_show_percent: 9,
  created: 230,
  created_per_day: 8.2,
  online: 115,
  online_percent: 50,
  reminded: 150,
  confirmed: 90,
  confirmed_percent: 60,
  team_per_day: 4.5,
  ...over,
});

export const business = (over: object = {}) => ({
  id: ORG_ID,
  name: "Clínica Sonrisas",
  created_at: "2026-12-02T15:00:00Z",
  weeks_count: 10,
  baseline_no_show_percent: 18 as number | null,
  totals: figures(),
  comparison: { result: "lower", points: 9 as number | null },
  ...over,
});

const period = { key: "4_weeks", from: "2027-01-18", to: "2027-02-14" };

export const metricsList = (organizations: object[] = [business()]) => ({
  period,
  overall: {
    improved: 1,
    comparable: 2,
    online: 115,
    created: 230,
    online_percent: 50,
    reminded: 150,
    confirmed: 90,
    confirmed_percent: 60,
  },
  organizations,
});

export const week = (from: string, over: object = {}) => ({ from, ...figures(over) });

export const metricsDetail = (over: { organization?: object; weeks?: object[] } = {}) => ({
  period: { key: "8_weeks", from: "2026-12-21", to: "2027-02-14" },
  organization: over.organization ?? business(),
  weeks: over.weeks ?? [
    week("2027-02-01", { no_shows: 9, finished: 70, no_show_percent: 13, team_per_day: null }),
    week("2027-02-08", { no_shows: 6, finished: 70, no_show_percent: 9, team_per_day: 5 }),
  ],
});

type Answer = (request: Request) => Response | Promise<Response>;

/** The operator API for the metric screens, over the organization one. */
export function metricsBackend(override: Record<string, Answer> = {}) {
  const { calls } = organizationsBackend(override);

  const route = (key: string, fallback: () => Response) => async (info: { request: Request }) => {
    const body: unknown = await info.request
      .clone()
      .json()
      .catch(() => undefined);
    calls.push({ method: info.request.method, url: new URL(info.request.url), body });
    return override[key] ? override[key](info.request) : fallback();
  };
  const json = (data: unknown) => () => HttpResponse.json({ data });

  server.use(
    http.get(`${PLATFORM}/metrics`, route("metrics", json(metricsList()))),
    http.get(
      `${PLATFORM}/organizations/:id/metrics`,
      route("businessMetrics", json(metricsDetail())),
    ),
    http.put(
      `${PLATFORM}/organizations/:id/no_show_baseline`,
      route("saveBaseline", json({ percent: 20, changed: true })),
    ),
    http.delete(
      `${PLATFORM}/organizations/:id/no_show_baseline`,
      route("removeBaseline", json({ percent: null, changed: true })),
    ),
  );
  return { calls };
}
