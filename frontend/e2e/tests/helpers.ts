import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import zlib from "node:zlib";
import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";
import { submitTotp } from "./staff-helpers";

export const PASSWORD = process.env.E2E_PASSWORD ?? "ceiba-demo-2026";

// The demo owners have the second factor on (see the development seeds).
const OWNERS_WITH_SECOND_FACTOR = new Set([
  "rosa@barberia-guegu.ceiba.test",
  "luis@salud-estilo.ceiba.test",
  "ana@multi-org.ceiba.test",
]);
const OWNER_TOTP_SECRET = "CEIBADEMOOWNERTOTP234567CEIBADEM";

/** Types the second step of a demo owner, once the password was accepted. */
export async function passSecondStep(page: Page) {
  await expect(page.getByRole("heading", { name: "Escriba su código" })).toBeVisible();
  const home = page.getByRole("navigation", { name: "Navegación principal" });
  await submitTotp(page, home, OWNER_TOTP_SECRET);
}

export async function signIn(page: Page, email: string) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  if (OWNERS_WITH_SECOND_FACTOR.has(email)) await passSecondStep(page);
}

/**
 * Evidence folder: the mounted evidence root plus the group of the branch under test (M2.04, error_500_endpoint_org),
 * or Playwright's own output folder when no evidence root is mounted.
 */
function evidenceDir(testInfo: TestInfo): string {
  const root = process.env.E2E_SCREENSHOT_DIR ?? testInfo.outputDir;
  const group = process.env.E2E_EVIDENCE_GROUP;
  return group ? join(root, group) : root;
}

/** Evidence screenshot, in addition to those Playwright saves on failure. */
export async function shot(page: Page, testInfo: TestInfo, name: string) {
  const path = join(evidenceDir(testInfo), `${name}.png`);
  await mkdir(dirname(path), { recursive: true });
  await page.screenshot({ path, fullPage: true });
}

/**
 * Horizontal overflow in px of the page AND of the sheet: with the fixed-height layout the sheet scrolls on its own,
 * so content wider than the screen would scroll inside it without the document ever growing.
 */
export function horizontalOverflow(page: Page) {
  return page.evaluate(() => {
    const sheet = document.getElementById("contenido-principal");
    const documentOverflow =
      document.documentElement.scrollWidth - document.documentElement.clientWidth;
    return Math.max(documentOverflow, sheet ? sheet.scrollWidth - sheet.clientWidth : 0);
  });
}

// ---- Company brand helpers (M2.04 specs) ----

/** A valid solid-color PNG generated at runtime, so no binary is committed. */
export function solidPng(
  width: number,
  height: number,
  [r, g, b]: [number, number, number],
): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([head, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8-bit RGB, no interlace
  const row = Buffer.concat([
    Buffer.from([0]),
    Buffer.from(Array.from({ length: width }, () => [r, g, b]).flat()),
  ]);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export const SVG_AS_PNG = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="red"/></svg>',
);

/** Contrast ratio (WCAG) between the computed text color and background color of an element. */
export async function computedContrast(locator: Locator): Promise<number> {
  return locator.evaluate((el) => {
    // A canvas normalizes any CSS color syntax (rgb, oklch, color-mix...) to sRGB bytes.
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const rgb = (css: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "#000";
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
    };
    const lum = ([r, g, b]: number[]) => {
      const f = (c: number) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
    };
    const style = getComputedStyle(el);
    const a = lum(rgb(style.color));
    const b = lum(rgb(style.backgroundColor));
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
}

export interface BrandSession {
  organizationId: string;
  companyId: string;
  csrf: string;
}

/** Ids of the signed-in context and the CSRF token, read through the page's own session. */
export async function brandSession(page: Page): Promise<BrandSession> {
  const me = await (await page.request.get("/api/v1/me")).json();
  const session = await (await page.request.get("/api/v1/auth/session")).json();
  return {
    organizationId: me.data.context.organization.id,
    companyId: me.data.context.company.id,
    csrf: session.data.csrf_token,
  };
}

export const brandingUrl = ({ organizationId, companyId }: BrandSession) =>
  `/api/v1/organizations/${organizationId}/companies/${companyId}/branding`;

const BRAND_TEXT_FIELDS = [
  "brand_name",
  "tagline",
  "primary_color",
  "secondary_color",
  "accent_color",
  "font_choice",
] as const;
type BrandTexts = Record<(typeof BRAND_TEXT_FIELDS)[number], string>;

/** Writes every text field of the brand ("" clears one) and drops every uploaded image. */
async function resetBranding(page: Page, session: BrandSession, texts: BrandTexts) {
  const form = new FormData();
  for (const field of BRAND_TEXT_FIELDS) form.append(field, texts[field]);
  for (const file of ["logo", "banner", "favicon"]) form.append("remove[]", file);
  const response = await page.request.patch(brandingUrl(session), {
    headers: { "X-CSRF-Token": session.csrf },
    multipart: form,
  });
  expect(response.ok(), `restoring a seeded brand answered ${response.status()}`).toBe(true);
}

/** Puts salon-estilo's demo brand back (colors, font, name, tagline) and drops any uploaded image. */
export async function restoreDemoBranding(page: Page, session: BrandSession) {
  await resetBranding(page, session, {
    brand_name: "Salón Estilo",
    tagline: "Su estilo, su momento",
    primary_color: "#8B2F5C",
    secondary_color: "#F4E4EC",
    accent_color: "#C8873A",
    font_choice: "nunito",
  });
}

/**
 * Puts barberia-guegu, the demo company with a public booking page, back as seeded: no brand at all and no images. The
 * state is fixed rather than read at run time, so a run killed before its cleanup does not become the next "before".
 */
export async function restoreSeededBookingBranding(page: Page, session: BrandSession) {
  const texts = Object.fromEntries(BRAND_TEXT_FIELDS.map((field) => [field, ""])) as BrandTexts;
  await resetBranding(page, session, texts);
}

/**
 * Console errors, page errors and failed responses of one test; the smoke asserts the list is empty at the end. A smoke
 * that cuts the network on purpose passes `requestFailures: false`, since its failed requests are the scenario.
 */
export function watch(page: Page, { requestFailures = true }: { requestFailures?: boolean } = {}) {
  const problems: string[] = [];
  // The anonymous session probe before login answers 401 by design (404 on the operator API), and Chrome logs it as a
  // console error.
  let anonymousProbes = 0;
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (/status of 40[14]/.test(message.text()) && anonymousProbes-- > 0) return;
    problems.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  if (requestFailures) {
    page.on("requestfailed", (request) => {
      const reason = request.failure()?.errorText ?? "";
      // A full navigation (page.goto) aborts the requests still in flight: that is not a failure of the app.
      if (reason !== "net::ERR_ABORTED")
        problems.push(`requestfailed: ${request.method()} ${request.url()} (${reason})`);
    });
  }
  page.on("response", (response) => {
    const probe =
      (response.status() === 401 && response.url().endsWith("/api/v1/auth/session")) ||
      (response.status() === 404 && response.url().endsWith("/api/v1/platform/auth/session"));
    if (probe) {
      anonymousProbes += 1;
      return;
    }
    if (response.status() >= 400)
      problems.push(`http ${response.status()}: ${response.request().method()} ${response.url()}`);
  });
  return problems;
}

/** «Archivar» asks first, in a dialog (a sheet on a phone) whose button names what it archives: this confirms it. */
export async function confirmArchive(page: Page) {
  await page.getByRole("button", { name: /^Archivar (servicio|profesional|recurso)$/ }).click();
}

/**
 * Creates a branch in the two-step modal and closes it at the hours, so the branch is left without any; ends on its
 * schedule page. Starts on the branch list.
 */
export async function createBranchWithoutHours(page: Page, name: string) {
  await page.getByRole("button", { name: "Nueva sucursal" }).click();
  const dialog = page.getByRole("dialog", { name: "Nueva sucursal" });
  await dialog.getByLabel("Nombre").fill(name);
  await dialog.getByRole("button", { name: "Crear y seguir con el horario" }).click();
  await expect(dialog.getByText(/^Paso 2 de 2/)).toBeVisible();
  await dialog.getByRole("button", { name: "Cerrar" }).first().click();
  await expect(dialog).toHaveCount(0);
  // The new branch's detail opens over the table: closed, the row's schedule link is reachable.
  await page
    .getByRole("complementary", { name })
    .getByRole("button", { name: "Cerrar el panel" })
    .click();
  await page.getByRole("link", { name: `Horario de ${name}`, exact: true }).click();
  await expect(page).toHaveURL(/\/branches\/[^/]+\/schedule$/);
}
