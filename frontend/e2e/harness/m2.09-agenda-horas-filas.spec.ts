import { expect, test, type Page } from "@playwright/test";
import { shot, signIn } from "../tests/helpers";

// UI QA smoke for the day with hours in rows, next to the R-Agenda prototype: 6 and 13 professionals at 1280 × 800,
// the compact floating cards (detail, arrivals, new appointment), the compact density and the resources view. Needs
// `SEED_DEMO_PASSWORD=<demo password> bin/rails demo:agenda_pilot`. Extra people are built in the browser on top of the
// pilot's real answers, and the 6-person salon hides the rest the same way: nothing is written to the API.
const PILOT_RECEPTION = "recepcion@piloto-interno.ceiba.test";
const FAKE_PREFIX = "0198f0a0-0000-7000-8000-";
// The prototype's people, for the clones that complete a salon of the size a test asks for.
const EXTRA_NAMES = [
  "Marcela Aguirre",
  "Tomás Zeledón",
  "Sofía Espinoza",
  "Ramiro Salinas",
  "Daniela Castro",
  "Jorge Lacayo",
  "Valeria Mendoza",
  "Héctor Ruiz",
  "Karla Mendieta",
  "Ana Gómez",
  "Pedro Hernández",
  "Luis Pérez",
];
const MIN_COLUMN_PX = 176;
const PANEL_WIDTH_PX = 320;

/** Today in the branch, or the Saturday before on a Sunday: the pilot has no appointments on Sundays. */
function pilotDay() {
  const day = new Date(
    `${new Date().toLocaleDateString("en-CA", { timeZone: "America/Managua" })}T12:00:00Z`,
  );
  if (day.getUTCDay() === 0) day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

type Json = Record<string, unknown> & { id: string };

/**
 * A salon of exactly `total` professionals: the pilot's real ones (up to `total`) and clones of the first with the
 * prototype's names, each with three appointments. Appointments of the real people left out are dropped too, so no
 * column is added for them.
 */
async function salonOf(page: Page, total: number) {
  const kept = new Set<string>();
  let fakeIds: string[] = [];
  let realId = "";
  await page.route(/\/appointments\/professionals(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { data: Json[] };
    const real = body.data.slice(0, total);
    for (const person of real) kept.add(person.id);
    realId = real[0]!.id;
    const extra = EXTRA_NAMES.slice(0, total - real.length);
    fakeIds = extra.map((_, index) => `${FAKE_PREFIX}${String(index).padStart(12, "0")}`);
    for (const id of fakeIds) kept.add(id);
    const clones = extra.map((display_name, index) => ({
      ...real[0]!,
      id: fakeIds[index]!,
      display_name,
    }));
    await route.fulfill({ response, json: { ...body, data: [...real, ...clones] } });
  });
  await page.route(
    new RegExp(`/professionals/${FAKE_PREFIX}\\d{12}/(schedule|time_offs)`),
    (route) =>
      route.continue({
        url: route
          .request()
          .url()
          .replace(new RegExp(`${FAKE_PREFIX}\\d{12}`), realId),
      }),
  );
  await page.route(/\/branches\/[^/]+\/appointments\?/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as {
      data: (Json & { professional_id: string; starts_at: string })[];
    };
    const own = body.data.filter((item) => kept.has(item.professional_id));
    const [model] = own;
    const opening = new Date(`${pilotDay()}T15:00:00Z`).getTime();
    const clones = model
      ? fakeIds.flatMap((professional_id, person) =>
          [45, 60, 30].map((minutes, index) => {
            const starts = opening + (index * 120 + person * 15) * 60_000;
            return {
              ...model,
              id: `${professional_id.slice(0, -2)}${person}${index}`,
              professional_id,
              resource_id: null,
              status: "confirmed",
              customer_name: `Cliente ${person + 1}-${index + 1}`,
              starts_at: new Date(starts).toISOString(),
              ends_at: new Date(starts + minutes * 60_000).toISOString(),
            };
          }),
        )
      : [];
    await route.fulfill({ response, json: { ...body, data: [...own, ...clones] } });
  });
}

/**
 * The prototype's moments on the pilot's real data: three people arriving soon (one late) and an absence from
 * 2:00 p. m. with its reason, whatever the time the smoke runs at.
 */
async function arrivalsAndAbsence(page: Page) {
  let absentId = "";
  await page.route(/\/appointments\/professionals(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { data: Json[] };
    absentId = body.data.at(-1)!.id;
    await route.fulfill({ response });
  });
  await page.route(/\/professionals\/[^/]+\/time_offs/, async (route) => {
    const response = await route.fetch();
    if (!route.request().url().includes(absentId)) return route.fulfill({ response });
    const body = (await response.json()) as { data: Json[] };
    const starts = new Date(`${pilotDay()}T20:00:00Z`).toISOString();
    // Until 10:00 p. m. in Managua: past the closing, so the band reads "desde".
    const ends = new Date(Date.parse(starts) + 8 * 60 * 60_000).toISOString();
    const absence = {
      id: "ausencia-smoke",
      starts_at: starts,
      ends_at: ends,
      reason: "Cita médica",
    };
    await route.fulfill({ response, json: { ...body, data: [...body.data, absence] } });
  });
  await page.route(/\/branches\/[^/]+\/appointments\?/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { data: (Json & { status: string })[] };
    const soon = [5, 20, -10].map((minutes) => Date.now() + minutes * 60_000);
    const data = body.data.map((item, index) =>
      index < soon.length
        ? {
            ...item,
            status: index === 2 ? "scheduled" : "confirmed",
            starts_at: new Date(soon[index]!).toISOString(),
            ends_at: new Date(soon[index]! + 45 * 60_000).toISOString(),
          }
        : item,
    );
    await route.fulfill({ response, json: { ...body, data } });
  });
}

async function openPilot(page: Page) {
  await signIn(page, PILOT_RECEPTION);
  await expect(page.getByRole("navigation", { name: "Navegación principal" })).toBeVisible();
  await page.goto(`/agenda?date=${pilotDay()}`);
  await expect(page.locator(".agenda-card").first()).toBeVisible();
  // The prototype's frame: the menu folded to its rail, which gives the agenda its width.
  const collapse = page.getByRole("button", { name: "Contraer menú" });
  if (await collapse.isVisible()) await collapse.click();
  await expect(page.getByRole("button", { name: "Expandir menú" })).toBeVisible();
}

const scroller = (page: Page) => page.locator("[data-slot=agenda-view] .ec-main");
const sheet = (page: Page) => page.locator("main");
const documentScrolls = (page: Page) =>
  page.evaluate(() => {
    const root = document.scrollingElement!;
    return root.scrollWidth > window.innerWidth || root.scrollHeight > window.innerHeight;
  });

test.describe("agenda del día con horas en filas", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("con 6 profesionales las columnas llenan el ancho sin scroll horizontal y miden al menos 176 px", async ({
    page,
  }, testInfo) => {
    await salonOf(page, 6);
    await openPilot(page);
    await expect(page.locator(".agenda-col")).toHaveCount(6);

    const widths = await page
      .locator(".ec-col-head")
      .evaluateAll((heads) => heads.map((head) => head.getBoundingClientRect().width));
    for (const width of widths) expect(width).toBeGreaterThanOrEqual(MIN_COLUMN_PX);
    const overflow = await scroller(page).evaluate((main) => main.scrollWidth - main.clientWidth);
    expect(overflow, "sin scroll horizontal mientras las columnas caben").toBeLessThanOrEqual(1);
    expect(await documentScrolls(page)).toBe(false);
    await shot(page, testInfo, "50-agenda-6-profesionales");
  });

  test("con 13 profesionales todo se alcanza por dentro con horas y encabezados fijos", async ({
    page,
  }, testInfo) => {
    await salonOf(page, 13);
    await openPilot(page);
    await expect(page.locator(".agenda-col")).toHaveCount(13);
    await shot(page, testInfo, "51-agenda-13-profesionales");

    const main = scroller(page);
    const hours = page.locator(".ec-body .ec-sidebar");
    const head = page.locator(".ec-header").first();
    const hoursX = (await hours.boundingBox())!.x;
    const headY = (await head.boundingBox())!.y;
    const moved = await main.evaluate((element) => {
      element.scrollLeft = element.scrollWidth;
      element.scrollTop = element.scrollHeight;
      return { left: element.scrollLeft, top: element.scrollTop };
    });
    expect(moved.left, "scroll horizontal interno").toBeGreaterThan(0);
    expect(moved.top, "scroll vertical interno").toBeGreaterThan(0);

    const last = page.locator(".agenda-col").last();
    const lastBox = (await last.boundingBox())!;
    const mainBox = (await main.boundingBox())!;
    expect(lastBox.x + lastBox.width).toBeLessThanOrEqual(mainBox.x + mainBox.width + 1);
    expect((await hours.boundingBox())!.x).toBe(hoursX);
    expect((await head.boundingBox())!.y).toBe(headY);
    expect(await documentScrolls(page)).toBe(false);
    await shot(page, testInfo, "52-agenda-13-profesionales-desplazada");
  });

  test("el detalle y las llegadas son tarjetas compactas arriba a la derecha; con un formulario largo tienen tope", async ({
    page,
  }, testInfo) => {
    await arrivalsAndAbsence(page);
    await openPilot(page);
    const frame = (await sheet(page).boundingBox())!;

    const card = page
      .locator(".ec-event", { has: page.locator(".agenda-card[data-tone=confirmed]") })
      .first();
    await card.click();
    const detail = page.locator("[data-slot=context-panel]");
    await expect(detail).toBeVisible();
    await expect(detail.getByText("Servicio", { exact: true })).toBeVisible();
    await expect(detail.getByText(/^\+505 \d{4} \d{4}$/)).toBeVisible();
    await expect(detail.getByRole("button", { name: "Marcar llegada" })).toBeVisible();
    await expect(card).toHaveAttribute("aria-current", "true");
    const box = (await detail.boundingBox())!;
    expect(Math.abs(box.width - PANEL_WIDTH_PX)).toBeLessThanOrEqual(2);
    expect(frame.x + frame.width - (box.x + box.width)).toBeLessThan(24);
    expect(box.y).toBeGreaterThan(frame.y);
    expect(box.height, "no recorre la hoja de arriba abajo").toBeLessThan(frame.height * 0.75);
    await expect(page.getByText(/^Ausente desde las 2:00\sp\.\sm\. · Cita médica$/)).toBeAttached();
    await shot(page, testInfo, "53-detalle-cita");

    // Escape closes the panel from inside it, where the focus is while someone works on it.
    await detail.getByRole("button", { name: "Cerrar detalle" }).focus();
    await page.keyboard.press("Escape");
    await expect(detail).toHaveCount(0);
    await expect(card).not.toHaveAttribute("aria-current", "true");
    await expect(card).toBeFocused();

    await page.getByRole("button", { name: /^Llegadas/ }).click();
    const arrivals = page.getByRole("complementary", { name: "Próximas llegadas" });
    await expect(
      arrivals.getByText("En la próxima hora y quien va hasta 30 min tarde"),
    ).toBeVisible();
    await expect(arrivals.getByRole("listitem")).toHaveCount(3);
    await expect(arrivals.getByRole("button", { name: "Llegó" })).toHaveCount(3);
    const arrivalsBox = (await arrivals.boundingBox())!;
    expect(Math.abs(arrivalsBox.width - PANEL_WIDTH_PX)).toBeLessThanOrEqual(2);
    expect(arrivalsBox.height).toBeLessThan(frame.height * 0.75);
    await shot(page, testInfo, "54-proximas-llegadas");
    await page.getByRole("button", { name: "Cerrar próximas llegadas" }).click();

    await page.getByRole("button", { name: "Nueva cita" }).click();
    const form = page.getByRole("complementary", { name: "Nueva cita" });
    await expect(form).toBeVisible();
    const formBox = (await form.boundingBox())!;
    expect(
      formBox.y + formBox.height,
      "el formulario se limita al alto de la hoja",
    ).toBeLessThanOrEqual(frame.y + frame.height + 1);
    const body = form.locator("[data-slot=context-panel-body]");
    expect(await body.evaluate((element) => getComputedStyle(element).overflowY)).toBe("auto");
    await shot(page, testInfo, "55-nueva-cita-con-tope");
  });

  test("densidad compacta y vista Recursos", async ({ page }, testInfo) => {
    await openPilot(page);
    await page.getByRole("button", { name: "Vista compacta" }).click();
    await expect(page.locator("[data-slot=agenda-view]")).toHaveAttribute(
      "data-density",
      "compact",
    );
    await shot(page, testInfo, "56-agenda-compacta");

    // The search fades what does not match, without asking the API.
    const searchRequests: string[] = [];
    const track = (request: { url(): string }) => {
      if (/[?&](q|search|term)=/.test(request.url())) searchRequests.push(request.url());
    };
    page.on("request", track);
    const firstName = (await page.locator(".agenda-card__name").first().textContent())!.trim();
    await page.getByRole("searchbox", { name: "Buscar cliente o profesional" }).fill(firstName);
    await expect(page.locator(".agenda-card[data-dimmed=true]").first()).toBeVisible();
    await expect(page.locator(".agenda-card:not([data-dimmed])").first()).toContainText(firstName);
    page.off("request", track);
    expect(searchRequests, "la búsqueda no consulta la API").toEqual([]);
    await shot(page, testInfo, "58-busqueda");
    await page.getByRole("searchbox", { name: "Buscar cliente o profesional" }).fill("");
    await page.getByRole("button", { name: "Vista cómoda" }).click();

    await page.getByRole("button", { name: "Recursos", exact: true }).click();
    await expect(page.locator(".agenda-col[data-kind=resource]").first()).toBeVisible();
    const view = page.getByRole("group", { name: "Vista de la agenda" });
    await expect(view.getByRole("button", { name: "Recursos" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(view.getByRole("button", { name: "Profesionales" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await shot(page, testInfo, "57-agenda-recursos");
  });
});
