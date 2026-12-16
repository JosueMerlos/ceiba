import { existsSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";
import { uniquePhone } from "../tests/agenda-helpers";
import { horizontalOverflow, shot } from "../tests/helpers";
import { DIST, serveProductionBuild, STRICT_CSP } from "./production-build";

// UI QA smoke for the public booking page on a computer (1440 × 900, the frame of the RPW-A boards):
//   1. the four RPW-A boards and the states, captured against the dev server (a slot taken at the last second and the
//      rate limit are answered by intercepting that one request), with the criteria of the milestone asserted;
//   2. the PRODUCTION build behind the ENFORCED strict CSP: the wide layout and its three centered dialogs raise no
//      violation.
// It WRITES: real bookings in barberia-guegu, each with a unique customer phone.
// Build the page first: docker compose exec -w /app/frontend panel pnpm --filter @ceiba/booking build
const VIEWPORT = { width: 1440, height: 900 };
test.use({ viewport: VIEWPORT });

const SLUG = "barberia-guegu";
const PAGE_API = `**/api/public/v1/c/${SLUG}`;
const action = (page: Page) => page.getByTestId("booking-footer-action");
const card = (page: Page) => page.getByRole("complementary", { name: "Su cita" });

// The demo branch has no phone and is the only one; the boards show a phone and a branch to change.
type PagePatch = (data: Record<string, unknown>) => Record<string, unknown>;
async function patchPage(page: Page, patch: PagePatch = (data) => data) {
  await page.route(new RegExp(`/api/public/v1/c/${SLUG}$`), async (route) => {
    try {
      const response = await route.fetch();
      const { data } = (await response.json()) as {
        data: { branches: Array<Record<string, unknown>> };
      };
      const branches = data.branches.map((branch) => ({
        ...branch,
        phone_e164: branch.phone_e164 ?? "+50522701234",
      }));
      await route.fulfill({ response, json: { data: patch({ ...data, branches }) } });
    } catch (error) {
      // In development StrictMode asks twice; the late answer can outlive the page.
      if (!page.isClosed() && !/disposed|closed/i.test(String(error))) throw error;
    }
  });
}

const withSecondBranch: PagePatch = (data) => {
  const [first] = data.branches as Array<Record<string, unknown>>;
  return {
    ...data,
    branches: [
      first,
      { ...first, id: "00000000-0000-7000-8000-000000000000", name: "Sucursal Altamira" },
    ],
  };
};

const answer = (status: number, code: string) => (route: Route) =>
  route.request().method() === "POST"
    ? route.fulfill({ status, json: { status, code } })
    : route.fallback();

async function toSchedule(page: Page, origin = "", professional?: RegExp) {
  await page.goto(`${origin}/c/${SLUG}`);
  await page.getByRole("button", { name: /Corte clásico/ }).click();
  await action(page).click();
  await expect(page.getByRole("heading", { name: "¿A qué hora?" })).toBeVisible();
  if (professional) await page.getByRole("button", { name: professional }).click();
  await expect(page.getByText("Buscando horas libres…")).toHaveCount(0);
}

/** A free time picked at random in the second week: free times are cached for 30 s and the phone's specs take the first. */
async function pickTime(page: Page) {
  const following = page.getByRole("button", { name: "Semana siguiente" });
  if ((await following.getAttribute("aria-disabled")) !== "true") await following.click();
  const nextDay = page.getByRole("button", { name: /^Ver el / });
  if (await nextDay.isVisible()) await nextDay.click();
  const times = page.locator("section[aria-labelledby='booking-h-time'] button[aria-pressed]");
  await expect(times.first()).toBeVisible();
  await times.nth(Math.floor(Math.random() * (await times.count()))).click();
  await expect(action(page)).toHaveAttribute("aria-disabled", "false");
}

async function toDetails(page: Page, origin = "") {
  await toSchedule(page, origin);
  await pickTime(page);
  await action(page).click();
  await expect(page.getByRole("heading", { name: "Sus datos" })).toBeVisible();
  await page.getByLabel("Nombre y apellido").fill("Marvin Ortega");
  await page.getByLabel("Teléfono").fill(uniquePhone(Date.now()));
}

/** Confirms; a time an earlier run just booked can still be offered (30 s cache), and the page recovers from it. */
async function confirmBooking(page: Page) {
  const done = page.getByRole("heading", { name: "¡Listo, Marvin!" });
  const conflict = page.getByText("Ese horario acaba de ocuparse.");
  await action(page).click();
  for (let attempt = 0; attempt < 3; attempt++) {
    await expect(done.or(conflict)).toBeVisible();
    if (await done.isVisible()) return;
    await pickTime(page);
    await action(page).click();
    await action(page).click();
  }
  await expect(done).toBeVisible();
}

const centered = async (page: Page, selector: string) => {
  const box = (await page.locator(selector).boundingBox())!;
  return (
    Math.abs(box.x + box.width / 2 - VIEWPORT.width / 2) <= 1 &&
    Math.abs(box.y + box.height / 2 - VIEWPORT.height / 2) <= 1
  );
};

test.describe("tableros a 1440 × 900", () => {
  test.beforeEach(async ({ page }, testInfo) => {
    if (!/^RPW-A-Estado-(Cargando|Cerrado)/.test(testInfo.title)) await patchPage(page);
  });

  test("RPW-A, -Hora, -Datos y -Lista: el flujo completo con un profesional elegido (criterios 1 a 5 y 7)", async ({
    page,
  }, testInfo) => {
    await page.goto(`/c/${SLUG}`);
    await expect(page.getByRole("heading", { name: "¿Qué se quiere hacer?" })).toBeVisible();
    expect((await page.getByRole("banner").boundingBox())!.width).toBe(VIEWPORT.width);
    await expect(page.getByTestId("booking-footer")).toHaveCount(0);
    await expect(page.locator("[aria-current='step']")).toHaveText(/Servicios/);
    await expect(page.getByRole("button", { name: "Sus datos" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await page.getByRole("button", { name: /Corte clásico/ }).click();
    await expect(card(page)).toContainText("Corte clásico");
    await expect(page.locator("[aria-live]")).toHaveCount(1);
    await expect(card(page).locator("[aria-live]")).toHaveCount(1);
    await shot(page, testInfo, "RPW-A");

    await action(page).click();
    await page.getByRole("button", { name: /^Don Efraín Blandón/ }).click();
    await expect(page.getByText("Buscando horas libres…")).toHaveCount(0);
    await pickTime(page);
    await expect(card(page)).toContainText("Don Efraín Blandón");
    await expect(card(page)).toContainText(/ · \d{1,2}:\d{2}\s*[ap]\.\s*m\. a /);
    await expect(page.locator("[aria-current='step']")).toHaveText(/Con quién y cuándo/);
    await shot(page, testInfo, "RPW-A-Hora");

    await action(page).click();
    await page.getByLabel("Nombre y apellido").fill("Marvin Ortega");
    await expect(card(page)).toContainText("Falta: su teléfono de 8 dígitos");
    await page.getByLabel("Teléfono").fill(uniquePhone(Date.now()));
    await expect(action(page)).toHaveText("Confirmar reserva");
    await shot(page, testInfo, "RPW-A-Datos");

    await confirmBooking(page);
    await expect(card(page)).toHaveCount(0);
    const column = (await page.getByTestId("booking-column").boundingBox())!;
    expect(column.width).toBeLessThanOrEqual(760);
    expect(Math.round(column.x * 2 + column.width)).toBe(VIEWPORT.width);
    expect(await horizontalOverflow(page)).toBe(0);
    await shot(page, testInfo, "RPW-A-Lista");
  });

  test("RPW-A-Hojas: sucursal, contacto y aviso como diálogos centrados", async ({
    page,
  }, testInfo) => {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await patchPage(page, withSecondBranch);
    await page.goto(`/c/${SLUG}`);

    await page.getByRole("button", { name: /^Sucursal: / }).click();
    await expect(page.getByRole("dialog", { name: "Elija la sucursal" })).toBeVisible();
    expect(await centered(page, "dialog[open]")).toBe(true);
    await shot(page, testInfo, "RPW-A-Hoja-Sucursal");
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: /^Llamar o escribir a / }).click();
    await expect(page.getByRole("link", { name: /Llamar al 2270 1234/ })).toBeVisible();
    expect(await centered(page, "dialog[open]")).toBe(true);
    await shot(page, testInfo, "RPW-A-Hoja-Contacto");
    await page.keyboard.press("Escape");

    await toDetails(page);
    await page.getByRole("button", { name: "aviso de privacidad" }).click();
    await expect(page.getByRole("dialog", { name: "Aviso de privacidad" })).toBeVisible();
    expect(await centered(page, "dialog[open]")).toBe(true);
    await shot(page, testInfo, "RPW-A-Hoja-Aviso");
  });

  test("RPW-A-Estado-Cargando: el esqueleto en la columna centrada", async ({ page }, testInfo) => {
    let release = () => {};
    await page.route(PAGE_API, async (route) => {
      await new Promise<void>((resolve) => (release = resolve));
      await route.fallback();
    });
    await page.goto(`/c/${SLUG}`);
    await expect(page.locator("[aria-busy='true']")).toBeVisible();
    await expect(page.getByTestId("booking-column")).toBeVisible();
    await shot(page, testInfo, "RPW-A-Estado-Cargando");
    release();
    await expect(page.getByRole("heading", { name: "¿Qué se quiere hacer?" })).toBeVisible();
  });

  test("RPW-A-Estado-Conflicto: vuelve al paso 2 con el aviso y la tarjeta", async ({
    page,
  }, testInfo) => {
    await page.route(`${PAGE_API}/appointments`, answer(409, "appointments.slot_unavailable"));
    await toDetails(page);
    await action(page).click();
    await expect(page.getByRole("alert")).toContainText("Ese horario acaba de ocuparse.");
    await expect(page.locator("[aria-current='step']")).toHaveText(/Con quién y cuándo/);
    await expect(card(page)).toContainText("Elija un día y una hora");
    await shot(page, testInfo, "RPW-A-Estado-Conflicto");
    await pickTime(page);
    await action(page).click();
    await expect(page.getByLabel("Nombre y apellido")).toHaveValue("Marvin Ortega");
  });

  test("RPW-A-Estado-SinHorarios: un día sin horas ofrece la siguiente libre, con la tarjeta", async ({
    page,
  }, testInfo) => {
    await toSchedule(page, "", /^Ramiro/);
    // Ramiro does not work on Mondays.
    await page
      .getByRole("button", { name: /^lunes / })
      .first()
      .click();
    await expect(page.getByText(/^Ramiro no tiene horas libres el lunes/)).toBeVisible();
    await expect(card(page)).toBeVisible();
    await shot(page, testInfo, "RPW-A-Estado-SinHorarios");
  });

  test("RPW-A-Estado-Limite: pide esperar en el paso 3 y la tarjeta no reserva", async ({
    page,
  }, testInfo) => {
    await page.route(`${PAGE_API}/appointments`, answer(429, "rate_limit.exceeded"));
    await toDetails(page);
    await action(page).click();
    await expect(page.getByRole("alert")).toContainText("Recibimos varias reservas seguidas");
    await expect(card(page)).toContainText("Espere unos minutos para intentarlo de nuevo");
    await expect(action(page)).toHaveAttribute("aria-disabled", "true");
    await shot(page, testInfo, "RPW-A-Estado-Limite");
  });

  test("RPW-A-Estado-Cerrado: con las reservas apagadas, la columna centrada", async ({
    page,
  }, testInfo) => {
    await patchPage(page, (data) => ({
      ...data,
      company: { ...(data.company as object), booking_enabled: false },
      services: [],
      professionals: [],
    }));
    await page.goto(`/c/${SLUG}`);
    await expect(
      page.getByRole("heading", { name: "Las reservas en línea no están disponibles" }),
    ).toBeVisible();
    await expect(page.getByTestId("booking-column")).toBeVisible();
    await shot(page, testInfo, "RPW-A-Estado-Cerrado");
  });
});

test.describe("build de producción con la CSP aplicada, a 1440 × 900", () => {
  let server: Server;
  let origin: string;

  test.beforeAll(async () => {
    expect(
      existsSync(join(DIST, "index.html")),
      "falta el build: pnpm --filter @ceiba/booking build",
    ).toBe(true);
    server = await serveProductionBuild();
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  test.afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  test("la distribución ancha y sus tres diálogos no generan violaciones de CSP", async ({
    page,
  }, testInfo) => {
    await page.addInitScript(() => {
      const seen: string[] = [];
      (window as unknown as { __csp: string[] }).__csp = seen;
      document.addEventListener("securitypolicyviolation", (event) =>
        seen.push(`${event.effectiveDirective} ${event.blockedURI}`),
      );
    });
    await patchPage(page, withSecondBranch);
    const response = await page.goto(`${origin}/c/${SLUG}`);
    expect(response?.headers()["content-security-policy"]).toBe(STRICT_CSP);
    await expect(page.getByRole("heading", { name: "¿Qué se quiere hacer?" })).toBeVisible();
    for (const opener of [/^Sucursal: /, /^Llamar o escribir a /]) {
      await page.getByRole("button", { name: opener }).click();
      expect(await centered(page, "dialog[open]")).toBe(true);
      await page.keyboard.press("Escape");
    }
    await toDetails(page, origin);
    await page.getByRole("button", { name: "aviso de privacidad" }).click();
    expect(await centered(page, "dialog[open]")).toBe(true);
    await page.keyboard.press("Escape");
    await confirmBooking(page);
    await shot(page, testInfo, "prod-computadora-lista");
    expect(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)).toEqual([]);
  });
});
