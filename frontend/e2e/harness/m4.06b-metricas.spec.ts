import { expect, type Page, type TestInfo } from "@playwright/test";
import { test } from "../tests/fixtures";
import { horizontalOverflow, shot } from "../tests/helpers";
import { BACKOFFICE_URL, signInStaff } from "../tests/staff-helpers";

// UI QA smoke of the pilot metrics on the back-office:
//   - every state the design draws, at its width, with the metrics answered by the test so the figures are the design's
//     example ones; 390 and 360 px without the page overflowing;
//   - the signup field and the organization's actions, on the real app;
//   - the real API: what the screen paints is what the server answered.
test.describe.configure({ mode: "serial", timeout: 180_000 });

const DESKTOP = { width: 1440, height: 900 };
const PHONES = [
  { width: 390, height: 844 },
  { width: 360, height: 800 },
];

// [finished, no_shows, created, online, reminded, confirmed, team] per week, as in the design.
const BUSINESSES = {
  salud: {
    name: "Grupo Salud & Estilo",
    baseline: 18,
    weeks:
      "58,10,66,14,52,30,5;61,9,70,18,55,34,6;44,6,49,14,40,25,4;52,7,63,20,47,31,5;66,8,74,27,60,41,6;69,8,77,30,63,44,6;71,7,80,34,65,47,7;73,7,82,36,67,49,7;70,6,79,36,64,48,7;76,6,85,40,70,53,7",
  },
  efrain: {
    name: "Barbería Don Efraín",
    baseline: 25,
    weeks:
      "38,9,47,10,30,14,2;41,9,50,14,33,17,2;55,11,62,20,45,25,3;58,10,66,25,48,29,3;60,10,69,29,50,32,3;62,9,70,32,52,35,3;59,8,68,33,49,34,3;64,8,73,37,54,38,3",
  },
  spa: {
    name: "Spa Laguna de Apoyo",
    baseline: null,
    weeks:
      "20,3,24,3,17,8,2;22,3,25,4,19,9,2;15,2,18,3,12,6,2;19,3,22,4,16,8,2;24,4,27,5,20,10,3;23,3,27,6,20,11,3;25,3,28,6,21,11,3;24,4,27,6,20,11,2;26,3,30,8,22,12,3;25,3,29,8,21,12,3",
  },
  vet: {
    name: "Clínica Veterinaria San Judas",
    baseline: 12,
    weeks:
      "30,4,34,2,24,9,3;33,4,36,3,27,10,3;31,5,35,3,25,9,3;24,3,27,2,19,7,2;28,4,32,3,23,8,3;34,5,38,4,28,10,3;35,5,39,4,29,10,3;33,5,37,4,27,9,3;36,5,40,5,30,11,3;34,5,38,5,28,10,3;35,5,39,5,29,11,3",
  },
  calvario: { name: "Barbería El Calvario", baseline: 20, weeks: "14,2,19,6,11,6,2" },
} as const;
type Key = keyof typeof BUSINESSES;

const MONDAYS = ["11-30", "12-07", "12-14", "12-21", "12-28"]
  .map((day) => `2026-${day}`)
  .concat(["01-04", "01-11", "01-18", "01-25", "02-01", "02-08"].map((day) => `2027-${day}`));
const PERIOD_WEEKS = { "4_weeks": 4, "8_weeks": 8, since_signup: 99 } as const;
const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);
const id = (key: Key) =>
  `0198f0a0-0000-7000-8000-${String(Object.keys(BUSINESSES).indexOf(key) + 1).padStart(12, "0")}`;

function figures(rows: number[][]) {
  const sum = (index: number) => rows.reduce((total, row) => total + row[index]!, 0);
  const [finished, noShows, created, online, reminded, confirmed] = [0, 1, 2, 3, 4, 5].map(sum);
  return {
    finished: finished!,
    no_shows: noShows!,
    no_show_percent: percent(noShows!, finished!),
    created: created!,
    created_per_day: Math.round((created! / (rows.length * 7)) * 10) / 10,
    online: online!,
    online_percent: percent(online!, created!),
    reminded: reminded!,
    confirmed: confirmed!,
    confirmed_percent: percent(confirmed!, reminded!),
    team_per_day: Math.round((sum(6) / rows.length) * 10) / 10,
  };
}

function report(key: Key, period: keyof typeof PERIOD_WEEKS) {
  const business = BUSINESSES[key];
  const all = business.weeks.split(";").map((week) => week.split(",").map(Number));
  const rows = all.slice(-PERIOD_WEEKS[period]);
  const mondays = MONDAYS.slice(-rows.length);
  const totals = figures(rows);
  const points = business.baseline === null ? null : totals.no_show_percent! - business.baseline;
  const result =
    totals.finished < 20
      ? "few"
      : points === null
        ? "no_baseline"
        : points < 0
          ? "lower"
          : points > 0
            ? "higher"
            : "same";
  return {
    organization: {
      id: id(key),
      name: business.name,
      created_at: "2026-12-02T15:00:00Z",
      weeks_count: rows.length,
      baseline_no_show_percent: business.baseline,
      totals,
      comparison: {
        result,
        points: result === "few" || points === null ? null : Math.abs(points),
      },
    },
    weeks: rows.map((row, index) => ({ from: mondays[index]!, ...figures([row]) })),
  };
}

const period = (key: string) => ({
  key,
  from: key === "4_weeks" ? "2027-01-18" : key === "8_weeks" ? "2026-12-21" : "2026-11-30",
  to: "2027-02-14",
});

function list(key: keyof typeof PERIOD_WEEKS) {
  const rows = (Object.keys(BUSINESSES) as Key[])
    .map((business) => report(business, key).organization)
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
  const sum = (field: "created" | "online" | "reminded" | "confirmed") =>
    rows.reduce((total, row) => total + row.totals[field], 0);
  const comparable = rows.filter((row) =>
    ["lower", "higher", "same"].includes(row.comparison.result),
  );
  return {
    period: period(key),
    overall: {
      improved: comparable.filter((row) => row.comparison.result === "lower").length,
      comparable: comparable.length,
      online: sum("online"),
      created: sum("created"),
      online_percent: percent(sum("online"), sum("created")),
      reminded: sum("reminded"),
      confirmed: sum("confirmed"),
      confirmed_percent: percent(sum("confirmed"), sum("reminded")),
    },
    organizations: rows,
  };
}

/** One business's detail with the stretch of its own weeks, as the server answers it. */
function stretch(key: keyof typeof PERIOD_WEEKS, detail: ReturnType<typeof report>) {
  return { ...detail, period: { ...period(key), from: detail.weeks[0]!.from } };
}

/** Answers the metrics with the design's example businesses; everything else stays real. */
async function example(page: Page, { empty = false } = {}) {
  await page.route(/\/api\/v1\/platform\/(organizations\/[^/]+\/)?metrics(\?|$)/, async (route) => {
    const url = new URL(route.request().url());
    const key = url.searchParams.get("period") as keyof typeof PERIOD_WEEKS;
    const organization = /organizations\/([^/]+)\//.exec(url.pathname)?.[1];
    const business = (Object.keys(BUSINESSES) as Key[]).find((item) => id(item) === organization);
    const data = business
      ? stretch(key, report(business, key))
      : empty
        ? { ...list(key), period: { key, from: null, to: null }, organizations: [] }
        : list(key);
    await route.fulfill({ json: { data } });
  });
}

/** The sheet scrolls on its own, so the viewport grows to its content to capture the whole screen. */
async function capture(page: Page, testInfo: TestInfo, name: string) {
  for (const size of [DESKTOP, ...PHONES]) {
    await page.setViewportSize(size);
    expect(await horizontalOverflow(page), `${name} a ${size.width}`).toBeLessThanOrEqual(0);
    const hidden = await page.evaluate(() => {
      const sheet = document.getElementById("contenido-principal");
      return sheet ? sheet.scrollHeight - sheet.clientHeight : 0;
    });
    await page.setViewportSize({ width: size.width, height: size.height + Math.max(0, hidden) });
    await shot(page, testInfo, `m4.06b-${name}-${size.width}`);
  }
  await page.setViewportSize(DESKTOP);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await signInStaff(page);
});

test("la lista: con negocios y sin semanas completas", async ({ page }, testInfo) => {
  await example(page);
  await page.goto(`${BACKOFFICE_URL}/metricas`);
  await expect(page.getByRole("row", { name: /Grupo Salud/ })).toBeVisible();
  await capture(page, testInfo, "metricas");

  await page.unrouteAll();
  await example(page, { empty: true });
  await page.reload();
  await expect(page.getByText("Todavía no hay una semana completa que mostrar")).toBeVisible();
  await capture(page, testInfo, "metricas-vacia");
});

test("un negocio: sus gráficos, la tabla y el diálogo", async ({ page }, testInfo) => {
  await example(page);
  await page.goto(`${BACKOFFICE_URL}/metricas/${id("salud")}`);
  await expect(page.getByRole("region", { name: "Ausencias" })).toBeVisible();
  await capture(page, testInfo, "metricas-negocio");

  await page.getByRole("button", { name: "Ver como tabla" }).click();
  await expect(page.getByRole("table")).toBeVisible();
  await capture(page, testInfo, "metricas-tabla");

  await page.getByRole("button", { name: "Ver gráficos" }).click();
  await page.getByRole("button", { name: "Cambiar" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await capture(page, testInfo, "metricas-dato");
});

test("un negocio sin dato de antes y uno en su primera semana", async ({ page }, testInfo) => {
  await example(page);
  await page.goto(`${BACKOFFICE_URL}/metricas/${id("spa")}`);
  await expect(page.getByText("Falta el dato de antes de Ceiba")).toBeVisible();
  await capture(page, testInfo, "metricas-sin-dato");

  await page.goto(`${BACKOFFICE_URL}/metricas/${id("calvario")}?periodo=4`);
  await expect(page.getByText("Pocas citas todavía")).toBeVisible();
  await capture(page, testInfo, "metricas-nuevo");
});

test("el alta, la organización y la API real", async ({ page }, testInfo) => {
  await page.goto(`${BACKOFFICE_URL}/organizaciones/nueva`);
  await page.getByLabel("Nombre de la organización").fill("Salud y Estilo");
  await page.getByLabel("Razón social (opcional)").fill("Salud y Estilo, S.A.");
  await page.getByLabel("Ausencias antes de Ceiba (opcional)").fill("18");
  await capture(page, testInfo, "alta-ausencias");

  const answer = await page.request.get(`${BACKOFFICE_URL}/api/v1/platform/metrics?period=4_weeks`);
  expect(answer.status()).toBe(200);
  const real = (await answer.json()).data as ReturnType<typeof list>;
  await page.goto(`${BACKOFFICE_URL}/metricas`);
  if (real.organizations.length === 0) {
    await expect(page.getByText("Todavía no hay una semana completa que mostrar")).toBeVisible();
  } else {
    for (const business of real.organizations) {
      const row = page.getByRole("row", { name: new RegExp(business.name) });
      await expect(row).toContainText(`${business.totals.created} en total`);
    }
  }
  await capture(page, testInfo, "metricas-api-real");

  await page.goto(`${BACKOFFICE_URL}/organizaciones`);
  await page.getByRole("link", { name: "Grupo Salud & Estilo" }).click();
  await expect(page.getByRole("link", { name: "Ver métricas" })).toBeVisible();
  await capture(page, testInfo, "organizacion");
});
