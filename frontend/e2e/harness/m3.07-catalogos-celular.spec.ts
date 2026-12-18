import { expect, test, type Page } from "@playwright/test";
import { RECEPTION } from "../tests/agenda-helpers";
import { brandSession, horizontalOverflow, shot, signIn, watch } from "../tests/helpers";

// UI QA smoke for catalogs and branches on a phone (360 × 800) and the branch card on a computer (1280 px):
//   - every P3-* board of the milestone, with its assertions, and no horizontal overflow;
//   - the Back of the browser closes a detail; leaving a form with changes asks first;
//   - a branch's address and phone saved from the panel show on the public booking page.
// It WRITES: Sucursal Centro of barberia-guegu gets a test address and phone (restored in afterAll), and a branch
// e2e-m307-<ts> is created in Clínica Sonrisa (branches cannot be deleted; m2.01 does the same).
const MANAGER = "empresa@barberia-guegu.ceiba.test";
const CLINIC_MANAGER = "empresa@clinica-sonrisa.ceiba.test";
const SLUG = "barberia-guegu";
const stamp = Date.now();
const newBranch = `e2e-m307-${stamp}`;
const testAddress = `Calle de prueba ${stamp}`;
const PHONE = { width: 360, height: 800 };

const nav = (page: Page) => page.getByRole("navigation", { name: "Navegación principal" });

async function noHorizontalOverflow(page: Page) {
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
}

type BranchRow = { id: string; name: string; address: string | null; phone_e164: string | null };
let centroBefore: BranchRow | null = null;

test.describe.configure({ mode: "serial" });

test.afterAll(async ({ browser }) => {
  if (!centroBefore) return;
  const page = await browser.newPage();
  await signIn(page, MANAGER);
  await expect(nav(page)).toBeVisible();
  const session = await brandSession(page);
  const response = await page.request.patch(
    `/api/v1/organizations/${session.organizationId}/companies/${session.companyId}/branches/${centroBefore.id}`,
    {
      headers: { "X-CSRF-Token": session.csrf },
      data: { address: centroBefore.address, phone_e164: centroBefore.phone_e164 },
    },
  );
  expect(response.ok()).toBe(true);
  await page.close();
});

test.describe("360 px", () => {
  test.use({ viewport: PHONE });

  test("P3-Catalogo-Movil y P3-Servicio-*: filas, detalle, edición con «Sin guardar» y «Atrás»", async ({
    page,
  }, testInfo) => {
    const problems = watch(page);
    await signIn(page, MANAGER);
    await nav(page).getByRole("link", { name: "Servicios" }).click();

    const list = page.getByRole("list", { name: "Servicios" });
    await expect(list).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(page.locator('[data-slot="catalog-fab"]')).toHaveText("Nuevo servicio");
    await noHorizontalOverflow(page);
    await shot(page, testInfo, "01-360-servicios-lista");

    await page.getByRole("searchbox", { name: "Buscar un servicio" }).fill("corte clasico");
    await expect(list.getByRole("button", { name: "Ver Corte clásico" })).toBeVisible();
    await list.getByRole("button", { name: "Ver Corte clásico" }).click();

    await expect(page).toHaveURL(/\/services\/[^/?]+$/);
    await expect(page.getByRole("heading", { level: 1, name: "Corte clásico" })).toBeVisible();
    await noHorizontalOverflow(page);
    await shot(page, testInfo, "02-360-servicio-detalle");

    await page.getByRole("button", { name: "Editar servicio" }).click();
    const form = page.getByRole("dialog", { name: "Editar servicio" });
    await expect(form).toHaveAttribute("data-slot", "form-screen");
    await form.getByLabel("Nombre").fill("Corte clásico (prueba)");
    await expect(form.getByText("Sin guardar")).toBeVisible();
    await shot(page, testInfo, "03-360-servicio-editar-sin-guardar");

    await form.getByRole("button", { name: "Cerrar" }).first().click();
    const confirm = page.getByRole("alertdialog", { name: "¿Salir sin guardar?" });
    await expect(confirm).toBeVisible();
    await shot(page, testInfo, "04-360-salir-sin-guardar");
    await confirm.getByRole("button", { name: "Salir sin guardar" }).click();
    await expect(form).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: "Corte clásico" })).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/\/services$/);
    await expect(page.getByRole("list", { name: "Servicios" })).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("P3-Servicio-Lectura: recepción lee el detalle sin acciones", async ({ page }, testInfo) => {
    const problems = watch(page);
    await signIn(page, RECEPTION);
    await nav(page).getByRole("link", { name: "Servicios" }).click();
    await expect(page.locator('[data-slot="catalog-fab"]')).toHaveCount(0);
    await page.getByRole("button", { name: "Ver Corte clásico" }).click();

    await expect(
      page.getByText("Solo lectura: quien administra la empresa puede cambiarlo."),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Editar servicio" })).toHaveCount(0);
    await noHorizontalOverflow(page);
    await shot(page, testInfo, "05-360-servicio-lectura");
    expect(problems).toEqual([]);
  });

  test("P3-Profesional-*: detalle, pestañas a pantalla completa y la hoja de una franja", async ({
    page,
  }, testInfo) => {
    const problems = watch(page);
    await signIn(page, MANAGER);
    await nav(page).getByRole("link", { name: "Profesionales" }).click();
    await expect(page.getByRole("list", { name: "Profesionales" })).toBeVisible();
    await shot(page, testInfo, "06-360-profesionales-lista");

    await page.getByRole("button", { name: "Ver Don Efraín Blandón" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Don Efraín Blandón" })).toBeVisible();
    await noHorizontalOverflow(page);
    await shot(page, testInfo, "07-360-profesional-detalle");

    await page.getByRole("button", { name: "Editar profesional" }).click();
    const form = page.getByRole("dialog", { name: "Don Efraín Blandón" });
    await expect(form).toHaveAttribute("data-slot", "form-screen");
    await form.getByRole("tab", { name: "Sucursal y horario" }).click();
    const slot = form.getByRole("button", { name: /^Editar la franja del lunes/ }).first();
    await expect(slot).toBeVisible();
    await shot(page, testInfo, "08-360-profesional-horario");

    await slot.click();
    const sheet = page.getByRole("dialog", { name: "Franja del lunes" });
    await expect(sheet.getByRole("button", { name: "Listo" })).toBeVisible();
    await shot(page, testInfo, "09-360-profesional-hoja-franja");
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test("P3-Sucursal-Movil y P3-Sucursal-Detalle: tarjetas, detalle y «Editar datos»", async ({
    page,
  }, testInfo) => {
    const problems = watch(page);
    await signIn(page, MANAGER);
    await expect(nav(page)).toBeVisible();
    const session = await brandSession(page);
    const branches = (await (
      await page.request.get(
        `/api/v1/organizations/${session.organizationId}/companies/${session.companyId}/branches`,
      )
    ).json()) as { data: BranchRow[] };
    centroBefore = branches.data.find((item) => item.name === "Sucursal Centro") ?? null;
    expect(centroBefore).not.toBeNull();

    await nav(page).getByRole("link", { name: "Sucursales" }).click();
    const cards = page.getByRole("list", { name: "Sucursales" });
    await expect(cards).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    // Today's line comes with the branch's hours, which load after the list.
    await expect(cards).toContainText(/Hoy (de|no abre)/);
    await noHorizontalOverflow(page);
    await shot(page, testInfo, "10-360-sucursales-tarjetas");

    await cards.getByRole("button", { name: /^Sucursal Centro/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Sucursal Centro" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Horario de atención" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Contacto" })).toBeVisible();
    await noHorizontalOverflow(page);
    await shot(page, testInfo, "11-360-sucursal-detalle");

    await page.getByRole("button", { name: "Editar datos" }).click();
    const form = page.getByRole("dialog", { name: "Datos de la sucursal" });
    await expect(form).toHaveAttribute("data-slot", "form-screen");
    await form.getByLabel(/^Dirección/).fill(testAddress);
    await form.getByLabel(/^Teléfono/).fill("2270 1234");
    await shot(page, testInfo, "12-360-sucursal-datos");
    await form.getByRole("button", { name: "Guardar datos" }).click();
    await expect(form).toHaveCount(0);
    await expect(page.getByText(testAddress)).toBeVisible();
    await expect(page.getByRole("region", { name: "Contacto" })).toContainText("+505 2270 1234");

    // AC6: the public booking page shows the branch's address.
    await page.goto(`/c/${SLUG}`);
    const header = page.getByRole("banner");
    if (!(await header.getByText(testAddress).isVisible())) {
      await page.getByRole("button", { name: /^Sucursal: / }).click();
    }
    await expect(page.getByText(testAddress).first()).toBeVisible();
    await shot(page, testInfo, "13-360-reserva-con-direccion");
    expect(problems).toEqual([]);
  });

  test("P3-Sucursal-Nueva y P3-Sucursal-Nueva-Horario: alta en dos pasos con el atajo de la semana", async ({
    page,
  }, testInfo) => {
    const problems = watch(page);
    await signIn(page, CLINIC_MANAGER);
    await nav(page).getByRole("link", { name: "Sucursales" }).click();
    await page.locator('[data-slot="catalog-fab"]').click();

    const form = page.getByRole("dialog", { name: "Nueva sucursal" });
    await expect(form.getByText("Paso 1 de 2")).toBeVisible();
    await form.getByLabel("Nombre").fill(newBranch);
    await form.getByLabel(/^Dirección/).fill("Frente al parque");
    await form.getByLabel(/^Teléfono/).fill("2270 9999");
    await noHorizontalOverflow(page);
    await shot(page, testInfo, "14-360-sucursal-nueva-datos");
    await form.getByRole("button", { name: "Crear y seguir con el horario" }).click();

    await expect(form.getByText("Paso 2 de 2")).toBeVisible();
    await form.getByRole("button", { name: "Lun–vie 9:00 – 6:00" }).click();
    await expect(form.getByText("5 días · 45 h por semana")).toBeVisible();
    await shot(page, testInfo, "15-360-sucursal-nueva-horario");
    await form.getByRole("button", { name: "Guardar horario" }).click();

    await expect(page.getByRole("heading", { level: 1, name: newBranch })).toBeVisible();
    await expect(page).toHaveURL(/\/branches\/[^/]+$/);
    await expect(page.getByRole("region", { name: "Horario de atención" })).toContainText(
      "5 días · 45 h",
    );
    expect(problems).toEqual([]);
  });

  test("P3-Sucursal-Horario: la semana por día a pantalla completa con la hoja de la franja", async ({
    page,
  }, testInfo) => {
    const problems = watch(page);
    await signIn(page, CLINIC_MANAGER);
    await nav(page).getByRole("link", { name: "Sucursales" }).click();
    await page.getByRole("button", { name: new RegExp(`^${newBranch}`) }).click();
    await page.getByRole("button", { name: "Editar horario" }).click();

    const screen = page.getByRole("dialog", { name: "Horario de atención" });
    await expect(screen).toHaveAttribute("data-slot", "form-screen");
    await expect(page.getByRole("grid")).toHaveCount(0);
    await expect(screen.getByText("5 días · 45 h por semana")).toBeVisible();
    await noHorizontalOverflow(page);
    await shot(page, testInfo, "16-360-sucursal-horario");

    await screen.getByRole("button", { name: /^Editar la franja del lunes/ }).click();
    await expect(page.getByRole("dialog", { name: "Franja del lunes" })).toBeVisible();
    await shot(page, testInfo, "17-360-sucursal-hoja-franja");
    await page.keyboard.press("Escape");
    await screen.getByRole("button", { name: "Cerrar" }).first().click();
    await expect(page).toHaveURL(/\/branches\/[^/]+$/);
    expect(problems).toEqual([]);
  });

  test("P3-Marca: la edición a pantalla completa", async ({ page }, testInfo) => {
    const problems = watch(page);
    await signIn(page, MANAGER);
    await expect(nav(page)).toBeVisible();
    await page.goto("/settings/branding");
    await expect(page.getByRole("region", { name: "Vista previa de la reserva" })).toBeVisible();
    await page.getByRole("button", { name: "Editar la marca" }).click();

    const form = page.getByRole("dialog", { name: "Editar la marca" });
    await expect(form).toHaveAttribute("data-slot", "form-screen");
    await noHorizontalOverflow(page);
    await shot(page, testInfo, "18-360-marca-pantalla-completa");
    await form.getByRole("button", { name: "Cerrar" }).first().click();
    await expect(form).toHaveCount(0);
    expect(problems).toEqual([]);
  });
});

test.describe("1280 px", () => {
  test.use({ viewport: { width: 1280, height: 860 } });

  test("Servicios y Profesionales siguen en tabla y modal", async ({ page }, testInfo) => {
    const problems = watch(page);
    await signIn(page, MANAGER);
    await nav(page).getByRole("link", { name: "Servicios" }).click();
    await expect(page.getByRole("table")).toBeVisible();
    await expect(page.locator('[data-slot="catalog-fab"]')).toHaveCount(0);
    await shot(page, testInfo, "20-1280-servicios");

    await nav(page).getByRole("link", { name: "Profesionales" }).click();
    await page.getByRole("button", { name: "Ver Don Efraín Blandón" }).click();
    await page
      .getByRole("complementary", { name: "Don Efraín Blandón" })
      .getByRole("button", { name: "Editar profesional" })
      .click();
    const modal = page.getByRole("dialog", { name: "Don Efraín Blandón" });
    await expect(modal).toBeVisible();
    await expect(modal).not.toHaveAttribute("data-slot", "form-screen");
    await shot(page, testInfo, "21-1280-profesional-modal");
    expect(problems).toEqual([]);
  });

  test("Sucursales: la tabla no cambia; tarjeta flotante y modal «Datos de la sucursal» (interfaz nueva)", async ({
    page,
  }, testInfo) => {
    const problems = watch(page);
    await signIn(page, MANAGER);
    await nav(page).getByRole("link", { name: "Sucursales" }).click();
    await expect(page.getByRole("table")).toBeVisible();
    await shot(page, testInfo, "22-1280-sucursales-tabla");

    await page.getByRole("button", { name: "Ver Sucursal Centro" }).click();
    const card = page.getByRole("complementary", { name: "Sucursal Centro" });
    await expect(card.getByRole("region", { name: "Contacto" })).toBeVisible();
    await shot(page, testInfo, "23-1280-sucursal-tarjeta");

    await card.getByRole("button", { name: "Editar datos" }).click();
    const modal = page.getByRole("dialog", { name: "Datos de la sucursal" });
    await expect(modal).not.toHaveAttribute("data-slot", "form-screen");
    await shot(page, testInfo, "24-1280-sucursal-datos-modal");
    await modal.getByRole("button", { name: "Cerrar" }).first().click();
    // The floating card sits over the row's right side, as every catalog card does: close it to reach "Horario".
    await card.getByRole("button", { name: "Cerrar el panel" }).click();
    await expect(page).toHaveURL(/\/branches$/);

    await page.getByRole("link", { name: "Horario de Sucursal Centro" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Horario de atención" }),
    ).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Horario de atención" })).toHaveCount(0);
    await shot(page, testInfo, "25-1280-sucursal-horario-rejilla");
    expect(problems).toEqual([]);
  });
});
