import { expect, test, type Locator, type Page } from "@playwright/test";
import { horizontalOverflow, shot, signIn, solidPng, watch } from "../tests/helpers";

// UI QA smoke for the brand screen against its board: sections, the booking preview beside them and the discard button,
// at 1440, 1280, 1024 and 360 px. It never saves: whatever it edits is discarded or left unsaved.
const MANAGER = "empresa@barberia-guegu.ceiba.test";
const SECTIONS = ["Empresa", "Estilo", "Colores", "Fuente", "Logo", "Banner", "Ícono de pestaña"];
const PREVIEW = "Vista previa de la reserva";

async function openBranding(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await signIn(page, MANAGER);
  await page
    .getByRole("navigation", { name: "Navegación principal" })
    .getByRole("link", { name: "Marca" })
    .click();
  await expect(page.getByRole("heading", { name: "Marca", level: 1 })).toBeVisible();
}

const preview = (page: Page) => page.getByRole("region", { name: PREVIEW });
const styleCards = (page: Page) => page.getByRole("group", { name: "Estilo" }).locator("label");

/** How many cards share the first one's row. */
async function cardsPerRow(cards: Locator) {
  const tops = await cards.evaluateAll((all) =>
    all.map((card) => card.getBoundingClientRect().top),
  );
  return tops.filter((top) => Math.abs(top - tops[0]!) < 2).length;
}

async function expectNothingClipped(cards: Locator) {
  const clipped = await cards.evaluateAll((all) =>
    all.filter((card) => card.scrollWidth > card.clientWidth).map((card) => card.textContent),
  );
  expect(clipped).toEqual([]);
}

for (const { width, height, perRow, beside } of [
  { width: 1440, height: 900, perRow: 4, beside: true },
  { width: 1280, height: 800, perRow: 2, beside: true },
  { width: 1024, height: 768, perRow: 4, beside: false },
]) {
  test(`${width}: secciones en orden, ${perRow} estilos por fila y la vista previa ${beside ? "al lado" : "debajo"}`, async ({
    page,
  }, testInfo) => {
    const problems = watch(page);
    await openBranding(page, { width, height });
    await expect(page.getByRole("heading", { level: 2 })).toHaveText([...SECTIONS, PREVIEW]);
    await page.evaluate(() => document.fonts.ready);

    expect(await cardsPerRow(styleCards(page))).toBe(perRow);
    await expectNothingClipped(styleCards(page));
    const form = (await page.locator("#branding-form").boundingBox())!;
    const sample = (await preview(page).boundingBox())!;
    if (beside) expect(sample.x).toBeGreaterThanOrEqual(form.x + form.width);
    else expect(sample.y).toBeGreaterThanOrEqual(form.y + form.height);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await shot(page, testInfo, `${width}-1-marca`);

    await page.locator("main").evaluate((main) => main.scrollTo(0, main.scrollHeight));
    if (beside) await expect(preview(page).getByText("Continuar")).toBeInViewport();
    await shot(page, testInfo, `${width}-2-marca-al-final`);
    expect(problems).toEqual([]);
  });
}

test("1280 con la barra contraída: cuatro estilos en una fila", async ({ page }, testInfo) => {
  await openBranding(page, { width: 1280, height: 800 });
  await page.locator("#barra-lateral").getByRole("button", { expanded: true }).first().click();
  await expect(page.locator("[data-collapsed=true]")).toBeVisible();
  await expect.poll(() => cardsPerRow(styleCards(page))).toBe(4);
  await expectNothingClipped(styleCards(page));
  await shot(page, testInfo, "1280-3-barra-contraida");
});

test("1440 con los datos del tablero: la captura que se compara con él", async ({
  page,
}, testInfo) => {
  await openBranding(page, { width: 1440, height: 1000 });
  await page.getByLabel("Nombre comercial").fill("Barbería El Güegüense");
  await page.getByLabel(/^Lema/).fill("Tradición y oficio desde 1968");
  await styleCards(page).filter({ hasText: "Bosque" }).click();
  await expect(page.getByRole("radio", { name: "Bosque" })).toBeChecked();
  await expect(preview(page).getByText("Tradición y oficio desde 1968")).toBeVisible();
  await page.mouse.move(0, 0);
  await shot(page, testInfo, "1440-3-como-el-tablero");
});

test("1280: los cambios se ven en vivo y «Descartar cambios» vuelve a lo guardado sin enviar nada", async ({
  page,
}, testInfo) => {
  const problems = watch(page);
  await openBranding(page, { width: 1280, height: 800 });
  let sent = false;
  page.on("request", (request) => {
    if (request.method() === "PATCH") sent = true;
  });
  const name = page.getByLabel("Nombre comercial");
  const before = await name.inputValue();
  const discard = page.getByRole("button", { name: "Descartar cambios" });
  await expect(discard).toHaveAttribute("aria-disabled", "true");

  await name.fill("Barbería Nueva");
  await styleCards(page).filter({ hasText: "Ciruela" }).click();
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: "logo.png",
      mimeType: "image/png",
      buffer: solidPng(90, 90, [30, 60, 200]),
    });
  await expect(preview(page).getByText("Barbería Nueva")).toBeVisible();
  await expect(preview(page).locator("img")).toBeVisible();
  await shot(page, testInfo, "1280-4-con-cambios");

  await discard.click();
  await expect(name).toHaveValue(before);
  await expect(preview(page).locator("img")).toHaveCount(0);
  await expect(discard).toBeFocused();
  await page.getByLabel("Color principal", { exact: true }).fill("#FFFF00");
  await expect(preview(page).getByText(/se mostrará oscuro/)).toBeVisible();
  await shot(page, testInfo, "1280-5-aviso-de-contraste");
  expect(sent).toBe(false);
  expect(problems).toEqual([]);
});

test("1280: un archivo demasiado pesado deja a la vista su error, aunque «Guardar marca» esté arriba", async ({
  page,
}, testInfo) => {
  await openBranding(page, { width: 1280, height: 800 });
  await page
    .locator('input[type="file"]')
    .last()
    .setInputFiles({ name: "icono.png", mimeType: "image/png", buffer: Buffer.alloc(201 * 1024) });
  await page.locator("main").evaluate((main) => main.scrollTo(0, 0));
  await page.getByRole("button", { name: "Guardar marca" }).click();

  await expect(page.getByText(/^El archivo pesa demasiado/)).toBeInViewport();
  await shot(page, testInfo, "1280-6-error-de-archivo");
});

test("360: la pantalla completa lleva las secciones y, debajo, la vista previa", async ({
  page,
}, testInfo) => {
  const problems = watch(page);
  await openBranding(page, { width: 360, height: 800 });
  await expect(preview(page)).toBeVisible();
  await shot(page, testInfo, "360-1-marca");

  await page.getByRole("button", { name: "Editar la marca" }).click();
  const form = page.getByRole("dialog", { name: "Editar la marca" });
  await expect(form.getByRole("heading", { level: 2 }).filter({ hasNotText: "Editar" })).toHaveText(
    [...SECTIONS, PREVIEW],
  );
  await expect(page.locator("[data-brand-scope]")).toHaveCount(1);
  const body = form.locator('[data-slot="form-screen-body"]');
  expect(await body.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  for (const [index, title] of ["Empresa", "Colores", "Logo", PREVIEW].entries()) {
    await form
      .getByRole("heading", { level: 2, name: title, exact: true })
      .evaluate((heading) => heading.scrollIntoView({ block: "start" }));
    await shot(page, testInfo, `360-${index + 2}-${title.split(" ")[0]!.toLowerCase()}`);
  }
  expect(problems).toEqual([]);
});
