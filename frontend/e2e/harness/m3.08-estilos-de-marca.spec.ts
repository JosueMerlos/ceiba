import { expect, test, type Page } from "@playwright/test";
import {
  brandingUrl,
  brandSession,
  computedContrast,
  horizontalOverflow,
  restoreDemoBranding,
  shot,
  signIn,
  watch,
} from "../tests/helpers";

// UI QA smoke for the suggested brand styles (board P3-Marca), at 1280 and 360 px:
//   - picking a style fills the colors and the font and the preview shows it before saving;
//   - changing a value turns the choice into «Personalizado»; a saved style opens checked;
//   - each style, saved and opened on the public booking page, keeps white text on its primary and the brand's own
//     focus ring (no contrast correction).
// It WRITES the brand of salon-estilo (the screen) and of barberia-guegu (the one with a public booking page); afterAll
// puts both back even when an assertion fails. No image is ever uploaded or removed.
const OWNER = "marta@salud-estilo.ceiba.test";
const BOOKING_MANAGER = "empresa@barberia-guegu.ceiba.test";
const SLUG = "barberia-guegu";
const TEXT_FIELDS = [
  "brand_name",
  "tagline",
  "primary_color",
  "secondary_color",
  "accent_color",
  "font_choice",
] as const;
type BrandText = Record<(typeof TEXT_FIELDS)[number], string | null>;
let bookingBrandBefore: BrandText | null = null;
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 360, height: 800 };
const STYLES = {
  Bosque: { primary: "#1D6C4E", secondary: "#E3EFE7", accent: "#F3E3B8", font: /^Figtree/ },
  Ciruela: { primary: "#6B2D5C", secondary: "#F3E8EF", accent: "#EBD9B0", font: /^Lora/ },
  Marino: { primary: "#1D4F7A", secondary: "#E4EEF6", accent: "#FADBD2", font: /^Nunito/ },
} as const;
type StyleName = keyof typeof STYLES;
const NOTICES = /se mostrará oscuro|no permite un texto legible|borde de foco usará/i;

test.describe.configure({ mode: "serial" });

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page, OWNER);
  await expect(page.getByRole("navigation", { name: "Navegación principal" })).toBeVisible();
  await restoreDemoBranding(page, await brandSession(page));
  await page.close();

  if (!bookingBrandBefore) return;
  const manager = await browser.newPage();
  await signIn(manager, BOOKING_MANAGER);
  await expect(manager.getByRole("navigation", { name: "Navegación principal" })).toBeVisible();
  const session = await brandSession(manager);
  const form = new FormData();
  for (const field of TEXT_FIELDS) form.append(field, bookingBrandBefore[field] ?? "");
  const response = await manager.request.patch(brandingUrl(session), {
    headers: { "X-CSRF-Token": session.csrf },
    multipart: form,
  });
  expect(response.ok()).toBe(true);
  await manager.close();
});

async function openBranding(page: Page, email = OWNER) {
  await signIn(page, email);
  await page
    .getByRole("navigation", { name: "Navegación principal" })
    .getByRole("link", { name: "Marca" })
    .click();
  await expect(page.getByRole("heading", { name: "Marca de la empresa" })).toBeVisible();
}

const styleGroup = (page: Page) => page.getByRole("group", { name: "Estilo" });
const styleRadio = (page: Page, name: string) =>
  styleGroup(page).getByRole("radio", { name: new RegExp(`^${name}`) });

// The radio is visually hidden inside its card, so a person (and this smoke) clicks the card.
const pickStyle = (page: Page, name: string) =>
  styleGroup(page)
    .locator("label")
    .filter({ has: page.getByRole("radio", { name: new RegExp(`^${name}`) }) })
    .click();

async function expectFields(page: Page, name: StyleName) {
  const style = STYLES[name];
  await expect(page.getByLabel("Color principal", { exact: true })).toHaveValue(style.primary);
  await expect(page.getByLabel("Color secundario", { exact: true })).toHaveValue(style.secondary);
  await expect(page.getByLabel("Color de acento", { exact: true })).toHaveValue(style.accent);
  await expect(page.getByRole("radio", { name: style.font })).toBeChecked();
}

test("1280: elegir Ciruela llena colores y fuente, la vista previa lo aplica sin guardar y un cambio pasa a Personalizado", async ({
  page,
}, testInfo) => {
  const problems = watch(page);
  await page.setViewportSize(DESKTOP);
  await openBranding(page);
  await expect(styleGroup(page).getByRole("radio")).toHaveCount(4);
  await shot(page, testInfo, "01-1280-marca-estilos");

  let saved = false;
  page.on("request", (request) => {
    if (request.method() === "PATCH" && request.url().includes("/branding")) saved = true;
  });
  await pickStyle(page, "Ciruela");
  await expectFields(page, "Ciruela");
  await expect(styleRadio(page, "Ciruela")).toBeChecked();
  const scope = page.locator("[data-brand-scope]");
  await expect(scope).toHaveAttribute("style", /--brand-primary:\s*#6B2D5C/i);
  await expect(scope).toHaveAttribute("style", /--brand-font:[^;]*Lora/);
  await expect(page.getByText(NOTICES)).toHaveCount(0);
  expect(saved).toBe(false);
  await shot(page, testInfo, "02-1280-ciruela-sin-guardar");

  await page.getByLabel("Color principal", { exact: true }).fill("#7A2D5C");
  await expect(styleRadio(page, "Personalizado")).toBeChecked();
  await expect(styleRadio(page, "Ciruela")).not.toBeChecked();
  await shot(page, testInfo, "03-1280-personalizado");
  expect(problems).toEqual([]);
});

test("360: la sección Estilo está en la pantalla completa de edición, sin desborde, y elegir Marino lo aplica", async ({
  page,
}, testInfo) => {
  const problems = watch(page);
  await page.setViewportSize(PHONE);
  await openBranding(page);
  await page.getByRole("button", { name: "Editar la marca" }).click();
  const form = page.getByRole("dialog", { name: "Personalizar" });
  await expect(form.getByRole("group", { name: "Estilo" })).toBeVisible();
  await form.getByRole("group", { name: "Estilo" }).scrollIntoViewIfNeeded();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await shot(page, testInfo, "04-360-marca-estilos");

  await pickStyle(page, "Marino");
  await expectFields(page, "Marino");
  await expect(form.getByText("Sin guardar")).toBeVisible();
  await form.getByRole("group", { name: "Estilo" }).scrollIntoViewIfNeeded();
  await shot(page, testInfo, "05-360-marino-elegido");
  expect(problems).toEqual([]);
});

for (const name of Object.keys(STYLES) as StyleName[]) {
  test(`${name} guardado abre marcado y en la reserva no necesita ninguna corrección de contraste`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(90_000);
    const problems = watch(page);
    await page.setViewportSize(DESKTOP);
    await openBranding(page, BOOKING_MANAGER);
    if (!bookingBrandBefore) {
      const saved = (await (await page.request.get(brandingUrl(await brandSession(page)))).json())
        .data;
      bookingBrandBefore = Object.fromEntries(
        TEXT_FIELDS.map((field) => [field, saved[field]]),
      ) as BrandText;
    }
    await pickStyle(page, name);
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByText("Marca guardada").first()).toBeVisible();

    await page.reload();
    await expect(styleRadio(page, name)).toBeChecked();
    await expectFields(page, name);
    await expect(page.getByText(NOTICES)).toHaveCount(0);

    const slug = name.toLowerCase();
    await page.setViewportSize(PHONE);
    // The public page is cached for 30 s on the server, so it is reloaded until the saved brand shows up.
    const readApplied = () =>
      page.evaluate(() => {
        const root = document.documentElement;
        const computed = getComputedStyle(root);
        return {
          primary: root.style.getPropertyValue("--brand-primary").trim().toUpperCase(),
          foreground: root.style.getPropertyValue("--brand-primary-foreground").trim(),
          ring: root.style.getPropertyValue("--ring").trim(),
          computedRing: computed.getPropertyValue("--ring").trim().toLowerCase(),
          canopy500: computed.getPropertyValue("--palette-canopy-500").trim().toLowerCase(),
        };
      });
    let applied = await readApplied();
    await expect
      .poll(
        async () => {
          await page.goto(`/c/${SLUG}`);
          await expect(page.getByRole("heading", { name: "¿Qué se quiere hacer?" })).toBeVisible();
          applied = await readApplied();
          return applied.primary;
        },
        { timeout: 45_000, intervals: [2_000, 5_000] },
      )
      .toBe(STYLES[name].primary);
    expect(applied.foreground).toBe("var(--palette-kapok-0)");
    expect(applied.ring).toBe("");
    expect(applied.computedRing).not.toBe(applied.canopy500);
    await page.getByRole("button", { name: /Corte clásico/ }).click();
    const next = page.getByRole("button", { name: "Continuar" });
    await expect(next).toBeEnabled();
    expect(await computedContrast(next)).toBeGreaterThanOrEqual(4.5);
    await shot(page, testInfo, `06-360-reserva-${slug}`);
    expect(problems).toEqual([]);
  });
}
