import { createReadStream, existsSync } from "node:fs";
import { createServer, request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize } from "node:path";
import { createGzip } from "node:zlib";
import { expect, test, type Page, type Route } from "@playwright/test";
import { uniquePhone } from "../tests/agenda-helpers";
import { horizontalOverflow, shot } from "../tests/helpers";

// UI QA smoke for the public booking page on a phone (360 × 800):
//   1. every board of the approved design, captured against the dev server (states the seeds cannot produce on demand,
//      such as a slot taken at the last second or the rate limit, are answered by intercepting that one request);
//   2. the PRODUCTION build served with the ENFORCED strict CSP: the whole flow, the three sheets and a real booking
//      raise no violation, and the page's LCP on "Fast 3G" stays under 2.5 s.
// It WRITES: two real bookings in barberia-guegu, each with a unique customer phone.
// Build the page first: docker compose exec -w /app/frontend panel pnpm --filter @ceiba/booking build
test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });

const SLUG = "barberia-guegu";
const PAGE_API = `**/api/public/v1/c/${SLUG}`;
const footerAction = (page: Page) => page.getByTestId("booking-footer-action");

async function toSchedule(page: Page, origin = "") {
  await page.goto(`${origin}/c/${SLUG}`);
  await page.getByRole("button", { name: /Corte clásico/ }).click();
  await footerAction(page).click();
  await expect(page.getByRole("heading", { name: "¿A qué hora?" })).toBeVisible();
  await expect(page.getByText("Buscando horas libres…")).toHaveCount(0);
}

/**
 * Picks one of the day's free times at random: free times are cached for 30 s, so always taking the first one would
 * collide with what the previous test or run just booked.
 */
async function pickTime(page: Page) {
  const nextDay = page.getByRole("button", { name: /^Ver el / });
  if (await nextDay.isVisible()) await nextDay.click();
  const times = page.locator("section[aria-labelledby='booking-h-time'] button[aria-pressed]");
  await expect(times.first()).toBeVisible();
  await times.nth(Math.floor(Math.random() * (await times.count()))).click();
  await expect(footerAction(page)).toHaveAttribute("aria-disabled", "false");
}

async function toDetails(page: Page, origin = "") {
  await toSchedule(page, origin);
  await pickTime(page);
  await footerAction(page).click();
  await expect(page.getByRole("heading", { name: "Sus datos" })).toBeVisible();
  await page.getByLabel("Nombre y apellido").fill("Mariela Castro");
  await page.getByLabel("Teléfono").fill(uniquePhone(Date.now()));
}

/**
 * Confirms and waits for "¡Listo, Mariela!". Free slots are cached for 30 s, so a time an earlier test (or run) just
 * booked can still be offered: the page must recover from that conflict, and here it does it for real.
 */
async function confirmBooking(page: Page) {
  const done = page.getByRole("heading", { name: "¡Listo, Mariela!" });
  const conflict = page.getByText("Ese horario acaba de ocuparse.");
  await footerAction(page).click();
  for (let attempt = 0; attempt < 3; attempt++) {
    await expect(done.or(conflict)).toBeVisible();
    if (await done.isVisible()) return;
    await pickTime(page);
    await footerAction(page).click();
    await footerAction(page).click();
  }
  await expect(done).toBeVisible();
}

// The demo branches have no phone; the boards show one (call, WhatsApp), so the page's answer gets the board's number.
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
      // In development StrictMode runs the page's effect twice; the second request can still be in flight when the test
      // ends and its page closes. Only that late answer is let go.
      if (!page.isClosed() && !/disposed|closed/i.test(String(error))) throw error;
    }
  });
}

const answer = (status: number, code: string) => (route: Route) =>
  route.request().method() === "POST"
    ? route.fulfill({ status, json: { status, code } })
    : route.fallback();

test.describe("tableros a 360 × 800", () => {
  test.beforeEach(async ({ page }, testInfo) => {
    // These three answer the page request their own way.
    if (!/^RP-(Estado-Cargando|Reserva-Marca|Estado-Cerrado)/.test(testInfo.title))
      await patchPage(page);
  });

  test("RP-Reserva, -Hora, -Datos y -Lista: el flujo completo con «Cualquiera»", async ({
    page,
  }, testInfo) => {
    await page.goto(`/c/${SLUG}`);
    await expect(page.getByRole("heading", { name: "¿Qué se quiere hacer?" })).toBeVisible();
    await page.getByRole("button", { name: /Corte clásico/ }).click();
    await expect(page.getByText(/^1 servicio · /)).toBeVisible();
    await shot(page, testInfo, "RP-Reserva");

    await footerAction(page).click();
    await expect(page.getByText("Buscando horas libres…")).toHaveCount(0);
    await pickTime(page);
    await expect(page.getByText(/libre a esa hora$/)).toBeVisible();
    await shot(page, testInfo, "RP-Reserva-Hora");

    await footerAction(page).click();
    await page.getByLabel("Nombre y apellido").fill("Mariela Castro");
    await page.getByLabel("Teléfono").fill(uniquePhone(Date.now()));
    await page.getByLabel(/^Correo/).fill("mariela@correo.test");
    await page.getByRole("checkbox", { name: /Recordarme por WhatsApp/ }).check();
    await expect(page.getByText(/^Total: /)).toBeVisible();
    await shot(page, testInfo, "RP-Reserva-Datos");

    await confirmBooking(page);
    await expect(page.getByText(/y al correo registrado/)).toBeVisible();
    await expect(page.getByText("mariela@correo.test")).toHaveCount(0);
    expect(await horizontalOverflow(page)).toBe(0);
    await shot(page, testInfo, "RP-Reserva-Lista");
  });

  test("RP-Reserva-Marca: la marca de la empresa pinta logo, botones y selección", async ({
    page,
  }, testInfo) => {
    // The demo company with a brand (salon-estilo) has no appointments module: the board's plum brand is given to the
    // barbershop's page instead.
    await patchPage(page, (data) => ({
      ...data,
      branding: {
        ...(data.branding as object),
        primary_color: "#8B2F5C",
        secondary_color: "#F4E4EC",
      },
    }));
    await page.goto(`/c/${SLUG}`);
    await page.getByRole("button", { name: /Corte clásico/ }).click();
    await expect(footerAction(page)).toHaveCSS("background-color", "rgb(139, 47, 92)");
    await shot(page, testInfo, "RP-Reserva-Marca");
  });

  test("RP-Estado-Cargando: esqueleto con aria-busy mientras llega el catálogo", async ({
    page,
  }, testInfo) => {
    let release = () => {};
    await page.route(PAGE_API, async (route) => {
      await new Promise<void>((resolve) => (release = resolve));
      await route.fallback();
    });
    await page.goto(`/c/${SLUG}`);
    await expect(page.locator("[aria-busy='true']")).toBeVisible();
    await expect(page.getByRole("status")).toHaveText("Cargando los servicios…");
    await shot(page, testInfo, "RP-Estado-Cargando");
    release();
    await expect(page.getByRole("heading", { name: "¿Qué se quiere hacer?" })).toBeVisible();
  });

  test("RP-Estado-Conflicto: la hora se ocupó, vuelve al paso 2 con los datos guardados", async ({
    page,
  }, testInfo) => {
    await page.route(`${PAGE_API}/appointments`, answer(409, "appointments.slot_unavailable"));
    await toDetails(page);
    await footerAction(page).click();
    await expect(page.getByRole("alert")).toContainText("Ese horario acaba de ocuparse.");
    await expect(page.getByRole("heading", { name: "¿A qué hora?" })).toBeVisible();
    await shot(page, testInfo, "RP-Estado-Conflicto");
    await pickTime(page);
    await footerAction(page).click();
    await expect(page.getByLabel("Nombre y apellido")).toHaveValue("Mariela Castro");
  });

  test("RP-Estado-SinHorarios: un día sin horas ofrece la siguiente libre y ver a cualquiera", async ({
    page,
  }, testInfo) => {
    await toSchedule(page);
    // Ramiro does not work on Mondays: his first Monday in the strip is a day without hours.
    await page.getByRole("button", { name: /^Ramiro/ }).click();
    await page
      .getByRole("button", { name: /^lunes / })
      .first()
      .click();
    await expect(page.getByText(/^Ramiro no tiene horas libres el lunes/)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Ver horas con cualquier profesional" }),
    ).toBeVisible();
    await shot(page, testInfo, "RP-Estado-SinHorarios");
  });

  test("RP-Estado-Limite: demasiadas reservas seguidas piden esperar y ofrecen WhatsApp", async ({
    page,
  }, testInfo) => {
    await page.route(`${PAGE_API}/appointments`, answer(429, "rate_limit.exceeded"));
    await toDetails(page);
    await footerAction(page).click();
    await expect(page.getByRole("alert")).toContainText("Recibimos varias reservas seguidas");
    await expect(footerAction(page)).toHaveAttribute("aria-disabled", "true");
    await shot(page, testInfo, "RP-Estado-Limite");
  });

  test("RP-Estado-Cerrado: con las reservas apagadas ofrece llamar y WhatsApp", async ({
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
    await expect(page.getByRole("link", { name: "Llamar al 2270 1234" })).toHaveAttribute(
      "href",
      "tel:+50522701234",
    );
    await shot(page, testInfo, "RP-Estado-Cerrado");
  });
});

// The policy production enforces on /c/*: the same one the dev proxy sends in report-only mode.
const STRICT_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; " +
  "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
const DIST = normalize(join(import.meta.dirname, "../../apps/booking/dist"));
const TYPES: Record<string, string> = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".html": "text/html",
};
const UPSTREAM = new URL(process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:8080");

/** The built page behind the enforced CSP, with /api passed to the dev proxy as if both shared an origin. */
function serveProductionBuild(): Promise<Server> {
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://local");
    if (url.pathname.startsWith("/api/")) {
      const upstream = httpRequest(
        {
          host: UPSTREAM.hostname,
          port: UPSTREAM.port,
          path: req.url,
          method: req.method,
          headers: { ...req.headers, host: UPSTREAM.host, origin: UPSTREAM.origin },
        },
        (reply) => {
          res.writeHead(reply.statusCode ?? 502, reply.headers);
          reply.pipe(res);
        },
      );
      req.pipe(upstream);
      return;
    }
    const asset = normalize(join(DIST, url.pathname.replace(/^\/c\//, "")));
    const file =
      asset.startsWith(DIST) && extname(asset) && existsSync(asset)
        ? asset
        : join(DIST, "index.html");
    // Compressed like any production front: the page's weight budget is measured in gzip.
    const compress =
      /\bgzip\b/.test(req.headers["accept-encoding"] ?? "") && extname(file) !== ".woff2";
    res.writeHead(200, {
      "content-type": TYPES[extname(file)] ?? "application/octet-stream",
      "content-security-policy": STRICT_CSP,
      ...(compress ? { "content-encoding": "gzip" } : {}),
    });
    const body = createReadStream(file);
    (compress ? body.pipe(createGzip()) : body).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

test.describe("build de producción con la CSP aplicada", () => {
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

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const seen: string[] = [];
      (window as unknown as { __csp: string[] }).__csp = seen;
      document.addEventListener("securitypolicyviolation", (event) =>
        seen.push(`${event.effectiveDirective} ${event.blockedURI}`),
      );
    });
  });

  const violations = (page: Page) =>
    page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);

  test("el flujo, las tres hojas y una reserva real no generan violaciones de CSP", async ({
    page,
  }, testInfo) => {
    // A second branch, as on the board, so the branch sheet opens; it is only looked at, never chosen.
    await patchPage(page, (data) => {
      const [first] = data.branches as Array<Record<string, unknown>>;
      const second = {
        ...first,
        id: "00000000-0000-7000-8000-000000000000",
        name: "Sucursal Altamira",
      };
      return { ...data, branches: [first, second] };
    });
    const response = await page.goto(`${origin}/c/${SLUG}`);
    expect(response?.headers()["content-security-policy"]).toBe(STRICT_CSP);
    await expect(page.getByRole("heading", { name: "¿Qué se quiere hacer?" })).toBeVisible();

    await page.getByRole("button", { name: /^Llamar o escribir a / }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await shot(page, testInfo, "prod-hoja-contacto");
    await page.getByRole("dialog").getByRole("button", { name: "Cerrar" }).click();
    await page.getByRole("button", { name: /^Sucursal: / }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Cerrar" }).click();

    await toDetails(page, origin);
    await page.getByRole("button", { name: "aviso de privacidad" }).click();
    await shot(page, testInfo, "prod-hoja-aviso");
    await page.getByRole("dialog").getByRole("button", { name: "Entendido" }).click();
    await confirmBooking(page);
    await shot(page, testInfo, "prod-lista");

    expect(await violations(page)).toEqual([]);
  });

  test("LCP con «Fast 3G» por debajo de 2,5 s (criterio 1, medido en local)", async ({
    page,
  }, testInfo) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    // Chrome DevTools' "Fast 3G" preset (now named "Slow 4G").
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 150 * 3.75,
      downloadThroughput: (1.6 * 1000 * 1000 * 0.9) / 8,
      uploadThroughput: (750 * 1000 * 0.9) / 8,
    });
    await page.addInitScript(() => {
      const box = { lcp: 0 };
      (window as unknown as { __lcp: typeof box }).__lcp = box;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) box.lcp = entry.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
    });

    await page.goto(`${origin}/c/${SLUG}`);
    await expect(page.getByRole("heading", { name: "¿Qué se quiere hacer?" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    const lcp = await page.evaluate(
      () => (window as unknown as { __lcp: { lcp: number } }).__lcp.lcp,
    );
    const waterfall = await page.evaluate(() =>
      (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).map(
        (entry) =>
          `${Math.round(entry.startTime)}-${Math.round(entry.responseEnd)} ${entry.name.replace(location.origin, "")}`,
      ),
    );
    console.warn(waterfall.join("\n"));
    testInfo.annotations.push({ type: "LCP Fast 3G (ms)", description: String(Math.round(lcp)) });
    console.warn(`LCP Fast 3G: ${Math.round(lcp)} ms`);
    await shot(page, testInfo, "prod-fast3g");

    expect(lcp).toBeGreaterThan(0);
    expect(lcp).toBeLessThan(2500);
    expect(await violations(page)).toEqual([]);
  });
});
