import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { horizontalOverflow, shot, signIn, watch } from "../tests/helpers";

// UI QA smoke for the business overview, the start page of who may count appointments:
//   - the states the design draws (month, quarter, year; every branch and one) and the ones it does not (empty, loading,
//     error), with the summary answered by the test so the figures are the design's example ones;
//   - the real API: what the screen paints is what the server answered.
// It only reads: choosing a branch changes nothing but the working context of the signed-in session.
const MANAGER = "empresa@barberia-guegu.ceiba.test";
const OWNER = "rosa@barberia-guegu.ceiba.test";
const BRANCH_MANAGER = "gerente@barberia-guegu.ceiba.test";
const NOON_MANAGUA = new Date("2026-12-15T15:00:00Z");
const SIZES = {
  "1440": { width: 1440, height: 900 },
  "390": { width: 390, height: 844 },
  "360": { width: 360, height: 800 },
};

type Branch = { id: string; name: string; active: boolean };
type Unit = "month" | "quarter" | "year";

const day = (month: number, date: number) => new Date(Date.UTC(2026, month - 1, date));
const iso = (date: Date) => date.toISOString().slice(0, 10);

const PERIODS = {
  month: {
    from: "2026-12-01",
    to: "2026-12-31",
    previous: ["2026-11-01", "2026-11-15"],
    unit: "day",
    starts: Array.from({ length: 15 }, (_, index) => day(12, index + 1)),
    values: [21, 24, 26, 25, 31, 27, 0, 22, 25, 23, 28, 33, 29, 0, 14],
    figures: [366, 4.1, 38, 112450],
    before: [336, 5.3, 32, 101306],
    factor: 1,
  },
  quarter: {
    from: "2026-10-01",
    to: "2026-12-31",
    previous: ["2026-07-01", "2026-09-15"],
    unit: "week",
    starts: Array.from({ length: 12 }, (_, index) => day(9, 28 + 7 * index)),
    values: [142, 150, 147, 158, 161, 155, 166, 170, 162, 175, 181, 96],
    figures: [1863, 4.8, 33, 571200],
    before: [1634, 5.4, 24, 492414],
    factor: 5.1,
  },
  year: {
    from: "2026-01-01",
    to: "2026-12-31",
    previous: ["2025-01-01", "2025-12-15"],
    unit: "month",
    starts: Array.from({ length: 12 }, (_, index) => day(index + 1, 1)),
    values: [410, 432, 468, 455, 490, 512, 498, 530, 541, 602, 648, 366],
    figures: [5952, 5.3, 24, 1824600],
    before: null,
    factor: 16.3,
  },
} as const;

const SERVICES = [
  ["Corte clásico", 148],
  ["Corte y barba", 97],
  ["Afeitado clásico", 54],
  ["Perfilado de barba", 39],
  ["Corte infantil", 28],
] as const;
const PROFESSIONALS = [
  ["Don Efraín Blandón", 121],
  ["Ramiro Solís", 104],
  ["Joel Membreño", 86],
  ["Kevin Arauz", 55],
] as const;

const figures = (values: readonly number[], scale: number) => {
  const [attended, noShow, online, revenue] = values as [number, number, number, number];
  return {
    attended: Math.round(attended * scale),
    no_shows: Math.round((attended * scale * noShow) / 100),
    no_show_rate: noShow,
    bookings: Math.round(attended * scale * 1.2),
    online_bookings: Math.round((attended * scale * 1.2 * online) / 100),
    online_rate: online,
    revenue: { amount_minor: Math.round(revenue * scale) * 100, currency: "NIO" },
  };
};

/** The design's example figures, in the shape of the API. */
function example(unit: Unit, branches: Branch[], chosen: Branch | null) {
  const period = PERIODS[unit];
  const scale = chosen ? (chosen.id === branches[0]?.id ? 0.56 : 0.44) : 1;
  const rows = (entries: readonly (readonly [string, number])[]) =>
    entries.map(([name, value], index) => ({
      id: `${unit}-${index}`,
      name,
      attended: Math.round(value * period.factor * scale),
    }));
  return {
    period: {
      unit,
      from: period.from,
      to: period.to,
      through: "2026-12-15",
      in_progress: true,
      time_zone: "America/Managua",
    },
    comparison: {
      from: period.previous[0],
      through: period.previous[1],
      first_period: !period.before,
      figures: period.before && figures(period.before, scale),
    },
    scope: { branch: chosen && { id: chosen.id, name: chosen.name }, branches },
    figures: figures(period.figures, scale),
    series: {
      unit: period.unit,
      buckets: period.starts.map((from, index) => ({
        from: iso(from),
        attended: Math.round(period.values[index]! * scale),
      })),
    },
    top_services: rows(SERVICES),
    top_professionals: rows(PROFESSIONALS),
    branch_ranking: chosen
      ? null
      : branches.slice(0, 2).map((branch, index) => ({
          id: branch.id,
          name: branch.name,
          attended: Math.round([205, 161][index]! * period.factor),
        })),
    today: chosen ? { appointments: 18, to_confirm: 4, free_gaps: 7 } : null,
  };
}

function empty(branches: Branch[]) {
  const data = example("month", branches, null);
  const nothing = {
    attended: 0,
    no_shows: 0,
    no_show_rate: null,
    bookings: 0,
    online_bookings: 0,
    online_rate: null,
    revenue: { amount_minor: 0, currency: "NIO" },
  };
  return {
    ...data,
    comparison: { ...data.comparison, first_period: true, figures: null },
    figures: nothing,
    series: {
      unit: "day",
      buckets: data.series.buckets.map((bucket) => ({ ...bucket, attended: 0 })),
    },
    top_services: [],
    top_professionals: [],
    branch_ranking: [],
  };
}

const SUMMARY = /\/appointments\/(branches\/([^/]+)\/)?summary(\?|$)/;

/**
 * The two branches of the design. Centro is the company's real one, so that choosing its pill is a real context switch;
 * the demo data has no Altamira, which is only ever drawn.
 */
async function companyBranches(page: Page): Promise<Branch[]> {
  const me = await (await page.request.get("/api/v1/me")).json();
  const { organization, company } = me.data.context;
  const response = await page.request.get(
    `/api/v1/organizations/${organization.id}/companies/${company.id}/branches?limit=100`,
  );
  const all = (await response.json()).data as Branch[];
  const centro = all.find((branch) => branch.name === "Sucursal Centro");
  expect(centro, "the demo company has Sucursal Centro").toBeTruthy();
  return [
    { id: centro!.id, name: centro!.name, active: true },
    { id: "0198f0a0-0000-7000-8000-00000000a1ta", name: "Sucursal Altamira", active: true },
  ];
}

async function answerWithExamples(page: Page, branches: Branch[]) {
  await page.route(SUMMARY, async (route) => {
    const url = new URL(route.request().url());
    const branchId = SUMMARY.exec(url.pathname)?.[2];
    const unit = (url.searchParams.get("period") ?? "month") as Unit;
    const chosen = branches.find((branch) => branch.id === branchId) ?? null;
    await route.fulfill({ json: { data: example(unit, branches, chosen) } });
  });
}

/** A capture once colors have finished changing and the shell has nothing loading. */
async function still(page: Page, testInfo: TestInfo, name: string) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
  await shot(page, testInfo, name);
}

const figureList = (page: Page) => page.getByRole("list", { name: "Cifras del periodo" });
const pill = (page: Page, name: string) =>
  page.getByRole("group", { name: "Sucursal" }).getByRole("button", { name });

for (const [width, viewport] of Object.entries(SIZES)) {
  test.describe(`${width} px`, () => {
    test.use({ viewport });

    test("los estados del lienzo: mes, trimestre y año, todas las sucursales y una", async ({
      page,
    }, testInfo) => {
      const problems = watch(page);
      await page.clock.setFixedTime(NOON_MANAGUA);
      await signIn(page, MANAGER);
      await expect(figureList(page)).toBeVisible();
      const branches = await companyBranches(page);
      await answerWithExamples(page, branches);
      await page.reload();

      await expect(page.getByRole("heading", { level: 1, name: /^Buenos días, / })).toBeVisible();
      // The sheet scrolls on its own inside the shell: a tall viewport is what shows all of it.
      await page.setViewportSize({ width: viewport.width, height: 2000 });
      await expect(figureList(page)).toContainText("366");
      await expect(page.getByRole("link", { name: "Ir a la agenda" })).toBeVisible();
      await expect(page.getByRole("region", { name: "Citas por sucursal" })).toBeVisible();
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      await still(page, testInfo, `${width}-mes-todas`);

      await page.getByRole("radio", { name: "Trimestre" }).click();
      await expect(page.getByText("Oct – dic 2026")).toBeVisible();
      await expect(figureList(page)).toContainText("que jul – sep a la fecha");
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      await still(page, testInfo, `${width}-trimestre-todas`);

      await page.getByRole("radio", { name: "Año", exact: true }).click();
      await expect(figureList(page)).toContainText("primer año con datos");
      await expect(figureList(page)).toContainText("5,952");
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      await still(page, testInfo, `${width}-anio-todas`);

      await page.getByRole("radio", { name: "Mes", exact: true }).click();
      await pill(page, "Sucursal Centro").click();
      await expect(page.getByRole("region", { name: "Hoy en Sucursal Centro" })).toBeVisible();
      await expect(page.getByRole("region", { name: "Citas por sucursal" })).toHaveCount(0);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      await still(page, testInfo, `${width}-mes-centro`);

      for (const [name, unit, onlyThere] of [
        ["Trimestre", "trimestre", "que jul – sep"],
        ["Año", "anio", "primer año con datos"],
      ] as const) {
        await page.getByRole("radio", { name, exact: true }).click();
        // Only the new period says this: the previous one stays on screen while it loads.
        await expect(figureList(page)).toContainText(onlyThere);
        expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
        await still(page, testInfo, `${width}-${unit}-centro`);
      }
      await page.getByRole("radio", { name: "Mes", exact: true }).click();
      await expect(figureList(page)).toContainText("que noviembre");

      const bar = page.getByRole("img", { name: /^Citas atendidas por día/ });
      await bar.locator("> div").nth(11).hover();
      await expect(bar.getByText("12: 18 citas")).toBeVisible();
      await still(page, testInfo, `${width}-mes-centro-detalle`);
      expect(problems).toEqual([]);
    });

    test("los estados que el lienzo no dibuja: cargando, sin datos y error", async ({
      page,
    }, testInfo) => {
      await page.clock.setFixedTime(NOON_MANAGUA);
      await signIn(page, MANAGER);
      await expect(figureList(page)).toBeVisible();
      const branches = await companyBranches(page);

      let release: () => void = () => {};
      const gate = new Promise<void>((resolve) => (release = resolve));
      await page.route(SUMMARY, async (route) => {
        await gate;
        await route.fulfill({ json: { data: empty(branches) } });
      });
      await page.reload();
      await expect(page.getByRole("status").getByText("Cargando el resumen")).toBeVisible();
      await shot(page, testInfo, `${width}-cargando`);

      release();
      await expect(figureList(page)).toContainText("Sin datos");
      await expect(page.getByText("Sin citas en este periodo.")).toBeVisible();
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      await shot(page, testInfo, `${width}-sin-datos`);

      await page.unroute(SUMMARY);
      await page.route(SUMMARY, (route) =>
        route.fulfill({
          status: 500,
          contentType: "application/problem+json",
          json: { type: "about:blank", title: "Error", status: 500, code: "internal.error" },
        }),
      );
      await page.reload();
      await expect(page.getByRole("button", { name: "Reintentar" })).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByRole("heading", { level: 1, name: /^Hola, / })).toBeVisible();
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      await shot(page, testInfo, `${width}-error`);
    });
  });
}

test.describe("API real", () => {
  test.use({ viewport: SIZES["1440"] });

  test("lo que pinta la pantalla es lo que respondió el servidor, por periodo y sucursal", async ({
    page,
  }, testInfo) => {
    const problems = watch(page);
    const answered = () =>
      page.waitForResponse((response) => SUMMARY.test(response.url()) && response.ok());
    const first = answered();
    await signIn(page, MANAGER);
    const month = (await (await first).json()).data;
    await expect(figureList(page)).toContainText(String(month.figures.attended));
    await shot(page, testInfo, "real-mes-todas");

    for (const [name, unit] of [
      ["Trimestre", "quarter"],
      ["Año", "year"],
    ] as const) {
      const next = answered();
      await page.getByRole("radio", { name }).click();
      const data = (await (await next).json()).data;
      expect(data.period.unit).toBe(unit);
      await expect(figureList(page)).toContainText(data.figures.attended.toLocaleString("es-NI"));
      await shot(page, testInfo, `real-${unit}-todas`);
    }

    const previous = answered();
    await page.getByRole("button", { name: "Periodo anterior" }).click();
    expect((await (await previous).json()).data.period.in_progress).toBe(false);
    expect(problems).toEqual([]);
  });

  test("un gerente de sucursal ve el día de su sucursal, sin elegir otra", async ({
    page,
  }, testInfo) => {
    const problems = watch(page);
    const answered = page.waitForResponse(
      (response) => SUMMARY.test(response.url()) && response.ok(),
    );
    await signIn(page, BRANCH_MANAGER);
    const data = (await (await answered).json()).data;

    expect(data.scope.branch.name).toBe("Sucursal Centro");
    expect(data.branch_ranking).toBeNull();
    const today = page.getByRole("region", { name: "Hoy en Sucursal Centro" });
    await expect(today).toContainText(`Citas de hoy${data.today.appointments}`);
    await expect(today).toContainText(`Huecos libres esta tarde${data.today.free_gaps}`);
    await expect(page.getByRole("group", { name: "Sucursal" })).toHaveCount(0);
    await shot(page, testInfo, "real-gerente-de-sucursal");
    expect(problems).toEqual([]);
  });

  test("la dueña no tiene agenda: entra al resumen sin el enlace", async ({ page }, testInfo) => {
    const problems = watch(page);
    await signIn(page, OWNER);

    await expect(figureList(page)).toBeVisible();
    await expect(page.getByRole("link", { name: "Ir a la agenda" })).toHaveCount(0);
    await shot(page, testInfo, "real-duena");
    expect(problems).toEqual([]);
  });
});
