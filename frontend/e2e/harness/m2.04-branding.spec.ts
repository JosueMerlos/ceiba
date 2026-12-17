import { expect, test, type Page } from "@playwright/test";
import {
  brandSession,
  brandingUrl,
  computedContrast,
  restoreDemoBranding,
  shot,
  signIn,
  solidPng,
  SVG_AS_PNG,
  type BrandSession,
} from "../tests/helpers";

// UI QA smoke for the company brand. It writes to salon-estilo and restores the demo brand (and removes the uploaded
// logo) at the end, even on failure. The logo on the public page (AC3) needs a company with one: salon-estilo has no
// appointments module by design, so AC3 uploads to barberia-guegu and puts it back as seeded (no brand, no images).
test.describe.configure({ mode: "serial" });

const MARTA = "marta@salud-estilo.ceiba.test";
const BOOKING_MANAGER = "empresa@barberia-guegu.ceiba.test";
const BOOKING_SLUG = "barberia-guegu";
// The public page is cached on the server for 30 s: a new logo may take that long to show.
const PUBLIC_PAGE_CACHE_MS = 45_000;
const nav = (page: Page) => page.getByRole("navigation", { name: "Navegación principal" });
const save = (page: Page) => page.getByRole("button", { name: "Guardar cambios" }).click();
const logoInput = (page: Page) => page.locator('input[type="file"]').first();

async function openBranding(page: Page) {
  await page.goto("/settings/branding");
  await expect(page.getByRole("heading", { name: "Marca de la empresa" })).toBeVisible();
}

let cleanup: Page;

test.beforeAll(async ({ browser }) => {
  cleanup = await (await browser.newContext()).newPage();
});

test.afterAll(async () => {
  await signIn(cleanup, MARTA);
  await expect(nav(cleanup)).toBeVisible();
  await restoreDemoBranding(cleanup, await brandSession(cleanup));
  await cleanup.context().clearCookies();
  await signIn(cleanup, BOOKING_MANAGER);
  await expect(nav(cleanup)).toBeVisible();
  await restoreSeededBookingBrand(cleanup, await brandSession(cleanup));
  await cleanup.context().close();
});

/** The barbershop as seeded: no brand at all, so its texts go back to empty and every image is dropped. */
async function restoreSeededBookingBrand(page: Page, session: BrandSession) {
  const form = new FormData();
  for (const field of [
    "brand_name",
    "tagline",
    "primary_color",
    "secondary_color",
    "accent_color",
    "font_choice",
  ])
    form.append(field, "");
  for (const file of ["logo", "banner", "favicon"]) form.append("remove[]", file);
  const response = await page.request.patch(brandingUrl(session), {
    headers: { "X-CSRF-Token": session.csrf },
    multipart: form,
  });
  expect(response.ok(), `restoring the barbershop's brand answered ${response.status()}`).toBe(
    true,
  );
}

test("AC1: #FFFF00 deja texto oscuro con contraste >= 4.5 y anillo de foco canopy-500", async ({
  page,
}, testInfo) => {
  await signIn(page, MARTA);
  await expect(nav(page)).toBeVisible();
  await nav(page).getByRole("link", { name: "Marca" }).click();
  await expect(page.getByRole("heading", { name: "Marca de la empresa" })).toBeVisible();
  await shot(page, testInfo, "ac1-1-pantalla-de-marca");

  await page.getByLabel("Color principal", { exact: true }).fill("#FFFF00");
  await expect(page.getByText(/el texto se mostrará oscuro/)).toBeVisible();
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Marca guardada").first()).toBeVisible();

  const cta = page.getByRole("button", { name: "Reservar cita" });
  const ratio = await computedContrast(cta);
  testInfo.annotations.push({ type: "contraste", description: ratio.toFixed(2) });
  expect(ratio).toBeGreaterThanOrEqual(4.5);

  const ring = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue("--ring").trim().toLowerCase(),
  );
  expect(ring).toBe("#2f8a66");

  // The ring really paints on a keyboard-focused control (not only declared on :root).
  await page.getByLabel("Nombre comercial").focus();
  await page.keyboard.press("Tab");
  await shot(page, testInfo, "ac1-2-amarillo-guardado");
});

test("AC2: un SVG renombrado logo.png se rechaza con el error bajo el campo", async ({
  page,
}, testInfo) => {
  await signIn(page, MARTA);
  await expect(nav(page)).toBeVisible();
  await openBranding(page);
  await logoInput(page).setInputFiles({
    name: "logo.png",
    mimeType: "image/png",
    buffer: SVG_AS_PNG,
  });
  await save(page);

  await expect(page.getByText("El archivo no es una imagen PNG, JPG o WebP.")).toBeVisible();
  await shot(page, testInfo, "ac2-svg-rechazado");
});

test("AC3: un logo reemplazado se ve tras recargar sin limpiar la caché", async ({
  page,
  context,
}, testInfo) => {
  // Each logo may wait out the public page's cache.
  test.setTimeout(2 * PUBLIC_PAGE_CACHE_MS + 30_000);
  await signIn(page, BOOKING_MANAGER);
  await expect(nav(page)).toBeVisible();
  await openBranding(page);

  await logoInput(page).setInputFiles({
    name: "logo-a.png",
    mimeType: "image/png",
    buffer: solidPng(120, 60, [200, 40, 40]),
  });
  await save(page);
  await expect(page.getByText("Marca guardada").first()).toBeVisible();

  const booking = await context.newPage();
  // The logo is decorative (the company name is written next to it), so it is found by place, not by name.
  const logo = booking.locator("header img");
  await booking.goto(`/c/${BOOKING_SLUG}`);
  await expect(async () => {
    await booking.reload();
    await expect(logo).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: PUBLIC_PAGE_CACHE_MS });
  const before = await logo.getAttribute("src");
  await shot(booking, testInfo, "ac3-1-logo-a");

  await openBranding(page);
  await logoInput(page).setInputFiles({
    name: "logo-b.png",
    mimeType: "image/png",
    buffer: solidPng(90, 90, [30, 60, 200]),
  });
  await save(page);
  await expect(page.getByText("Marca guardada").first()).toBeVisible();

  let after: string | null = null;
  await expect(async () => {
    await booking.reload();
    after = await logo.getAttribute("src", { timeout: 2_000 });
    expect(after).not.toBeNull();
    expect(after).not.toBe(before);
  }).toPass({ timeout: PUBLIC_PAGE_CACHE_MS });
  await expect
    .poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await shot(booking, testInfo, "ac3-2-logo-b-tras-recargar");
});

test("AC4: una empresa sin marca usa la paleta de la plataforma", async ({ page }, testInfo) => {
  await page.goto("/c/clinica-sonrisa");
  // The booking page is up once its first step shows; the palette is read from :root after that.
  await expect(page.getByRole("heading", { name: "¿Qué se quiere hacer?" })).toBeVisible();
  const result = await page.evaluate(() => {
    const root = document.documentElement;
    const computed = getComputedStyle(root);
    return {
      primary: computed.getPropertyValue("--brand-primary").trim().toLowerCase(),
      canopy600: computed.getPropertyValue("--palette-canopy-600").trim().toLowerCase(),
      inline: root.getAttribute("style") ?? "",
    };
  });
  expect(result.primary).toBe(result.canopy600);
  expect(result.inline).not.toContain("--brand");
  await shot(page, testInfo, "ac4-sin-marca");
});

test("AC5: un branch_manager no ve Marca, la pantalla niega el acceso y el PATCH da 403", async ({
  page,
  browser,
}, testInfo) => {
  const ownerPage = await (await browser.newContext()).newPage();
  await signIn(ownerPage, MARTA);
  await expect(nav(ownerPage)).toBeVisible();
  const target: BrandSession = await brandSession(ownerPage);
  await ownerPage.context().close();

  await signIn(page, "gerente@salud-estilo.ceiba.test");
  await expect(page.getByRole("heading", { name: /^Hola, / })).toBeVisible();
  await expect(page.getByRole("link", { name: "Marca" })).toHaveCount(0);

  await page.goto("/settings/branding");
  await expect(page.getByRole("heading", { name: "No tiene permiso para ver esto" })).toBeVisible();
  await shot(page, testInfo, "ac5-sin-acceso");

  const own = await brandSession(page);
  const response = await page.request.patch(
    `/api/v1/organizations/${target.organizationId}/companies/${target.companyId}/branding`,
    { multipart: { brand_name: "Intruso" }, headers: { "X-CSRF-Token": own.csrf } },
  );
  expect(response.status()).toBe(403);
});
