import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import {
  DON_EFRAIN,
  RAMIRO,
  RECEPTION,
  freeTimes,
  nextWorkingDay,
  sidePanel,
  startBooking,
  uniquePhone,
} from "../tests/agenda-helpers";
import { brandSession, horizontalOverflow, shot, signIn } from "../tests/helpers";
import {
  blocks,
  closeWeek,
  hourEdge,
  openBranch,
  rowMiddle,
  timeline,
} from "../tests/schedule-grid";

// UI QA smoke for the design fidelity of the catalogs, the schedules and the customer profile, next to the R-Catalogo,
// R-Horario, R-Profesional-Modal, R-Cliente and R-Cliente-Nuevo prototypes, at 1280 × 800. It reuses the e2e branch of
// Clínica Sonrisa that the M2.08 smoke draws on, gives it the prototype's week for the run and leaves it closed again. It
// CREATES a professional (archived at the end) and, in Barbería, a customer with three appointments (cancelled and the
// customer archived at the end).
const CLINIC_MANAGER = "empresa@clinica-sonrisa.ceiba.test";
const CLINIC_BRANCH = "Clínica Sonrisa Central";
const BRANCH = "e2e-horario-bloques";
const ALL_BRANCHES = "Todas las sucursales";
const stamp = Date.now();
const professionalName = `qa-m210-${stamp}`;
const customerName = `qa-m210-${stamp}`;
const customerPhone = uniquePhone(stamp, 210);

/** The prototype's week: Monday to Friday 8:00–12:00 and 1:00–6:00 p. m., Saturday 8:00–1:00 p. m., Sunday closed. */
const MONDAY = [
  { starts_at_local: "08:00", ends_at_local: "12:00" },
  { starts_at_local: "13:00", ends_at_local: "18:00" },
];
const WEEKDAYS = [1, 2, 3, 4, 5].flatMap((weekday) => MONDAY.map((slot) => ({ weekday, ...slot })));
const PROTOTYPE_WEEK = [
  ...WEEKDAYS,
  { weekday: 6, starts_at_local: "08:00", ends_at_local: "13:00" },
];
const AXIS = [
  "6 a. m.",
  "7 a. m.",
  "8 a. m.",
  "9 a. m.",
  "10 a. m.",
  "11 a. m.",
  "12 p. m.",
  "1 p. m.",
  "2 p. m.",
  "3 p. m.",
  "4 p. m.",
  "5 p. m.",
  "6 p. m.",
  "7 p. m.",
  "8 p. m.",
];
const DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

const nav = (page: Page) => page.getByRole("navigation", { name: "Navegación principal" });
const collapsed = (text: string) => text.replace(/\s+/g, " ").trim();
type Slot = { weekday: number; starts_at_local: string; ends_at_local: string };
const sorted = (slots: Slot[]) =>
  [...slots].sort(
    (a, b) => a.weekday - b.weekday || a.starts_at_local.localeCompare(b.starts_at_local),
  );

test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 1280, height: 800 } });

/** Console errors and failed requests of the whole test; asserted at the end. */
function watch(page: Page) {
  const problems: string[] = [];
  // The anonymous session probe before login answers 401 by design (and Chrome logs it as a console error).
  let anonymousProbes = 0;
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (/status of 401/.test(message.text()) && anonymousProbes-- > 0) return;
    problems.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  page.on("requestfailed", (request) => {
    const reason = request.failure()?.errorText ?? "";
    if (reason !== "net::ERR_ABORTED")
      problems.push(`requestfailed: ${request.method()} ${request.url()} (${reason})`);
  });
  page.on("response", (response) => {
    if (response.status() === 401 && response.url().endsWith("/api/v1/auth/session")) {
      anonymousProbes += 1;
      return;
    }
    if (response.status() >= 400)
      problems.push(`http ${response.status()}: ${response.request().method()} ${response.url()}`);
  });
  return problems;
}

/** Evidence once the page is still: an opening dialog or a switch caught mid-transition is not what the user sees. */
async function settledShot(page: Page, testInfo: TestInfo, name: string) {
  // Finite animations only, and never more than a second: an endless one (a spinner) must not hold the shot.
  await page.evaluate(() =>
    Promise.race([
      Promise.all(
        document
          .getAnimations()
          .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
          .map((animation) => animation.finished.catch(() => undefined)),
      ),
      new Promise((resolve) => setTimeout(resolve, 1_000)),
    ]),
  );
  await shot(page, testInfo, name);
}

/** The prototypes draw the menu folded to its rail; the catalog one is the exception. */
async function foldMenu(page: Page) {
  const fold = page.getByRole("button", { name: "Contraer menú" });
  if (await fold.isVisible()) await fold.click();
  await expect(page.getByRole("button", { name: "Expandir menú" })).toBeVisible();
}

/** Switches the working context to one branch (or back to every branch) from the global selector. */
async function switchBranch(page: Page, name: string) {
  const option = page.getByRole("menuitemradio", { name, exact: true });
  await page.getByRole("button", { name: /Cambiar el contexto de trabajo/ }).click();
  await option.click();
  await expect(option).toHaveCount(0);
}

/** Gives the branch on screen a whole week through the API, the way `closeWeek` empties it. */
async function setWeek(page: Page, slots: Slot[]) {
  const branchId = /\/branches\/([^/]+)\/schedule$/.exec(new URL(page.url()).pathname)?.[1];
  if (!branchId) throw new Error(`not on a branch schedule: ${page.url()}`);
  const session = await brandSession(page);
  const response = await page.request.put(
    `/api/v1/organizations/${session.organizationId}/companies/${session.companyId}/appointments/branches/${branchId}/schedule`,
    { headers: { "X-CSRF-Token": session.csrf }, data: { slots } },
  );
  expect(response.ok(), `setting the week answered ${response.status()}`).toBe(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Horario de atención" })).toBeVisible();
}

/** The branch page as the clinic's manager, with the prototype's week. */
async function openPrototypeWeek(page: Page) {
  await signIn(page, CLINIC_MANAGER);
  await expect(nav(page)).toBeVisible();
  await openBranch(page, BRANCH);
  await setWeek(page, PROTOTYPE_WEEK);
  await foldMenu(page);
  await expect(blocks(page)).toHaveCount(11);
}

const block = (page: Page, day: string, range: string) =>
  timeline(page).getByRole("button", { name: `${day}, ${range}` });

/**
 * Where the 9 p. m. edge falls against the grid. The axis marks are labels as wide as their text, so the end of the last
 * hour is the 8 p. m. mark plus one hour's width.
 */
function gridMeasure(page: Page) {
  return timeline(page).evaluate((grid) => {
    const left = (hour: number) =>
      grid.querySelector(`[data-hour="${hour}"]`)!.getBoundingClientRect().left;
    const hourWidth = (left(20) - left(6)) / 14;
    const main = grid.querySelector<HTMLElement>(".ec-main")!;
    return {
      viewport: window.innerWidth,
      gridRight: grid.getBoundingClientRect().right,
      trackRight: grid.querySelector(".schedule-axis__track")!.getBoundingClientRect().right,
      bodyRight: grid.querySelector(".ec-body")!.getBoundingClientRect().right,
      endOf9pm: left(20) + hourWidth,
      hourWidth,
      gridScroll: { scrollWidth: grid.scrollWidth, clientWidth: grid.clientWidth },
      calendarScroll: {
        scrollWidth: main.scrollWidth,
        clientWidth: main.clientWidth,
        overflowX: getComputedStyle(main).overflowX,
      },
    };
  });
}

test.afterAll(async ({ browser }) => {
  // A fresh session: the test that failed may have left its page anywhere.
  const context = await browser.newContext({ locale: "es-NI", timezoneId: "America/Managua" });
  const page = await context.newPage();
  await signIn(page, CLINIC_MANAGER);
  await expect(nav(page)).toBeVisible();
  // The M2.08 smoke expects the shared branch closed, as it was before this run.
  await openBranch(page, BRANCH);
  await closeWeek(page);
  await switchBranch(page, ALL_BRANCHES);
  await nav(page).getByRole("link", { name: "Profesionales" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Profesionales" })).toBeVisible();
  const archive = page.getByRole("button", { name: `Archivar ${professionalName}` });
  await archive.waitFor({ timeout: 5_000 }).then(
    () => archive.click(),
    () => undefined,
  );
  await expect(page.getByRole("button", { name: `Ver ${professionalName}` })).toHaveCount(0);
  await context.close();
});

test("AC4/AC5/AC6: el gerente lee el horario de la sucursal y la grilla termina a las 9 p. m. en su borde derecho", async ({
  page,
}, testInfo) => {
  const problems = watch(page);
  await openPrototypeWeek(page);

  // AC4: crumb, title, chips and the only action.
  const crumb = page.getByRole("navigation", { name: "Ruta" });
  await expect(crumb.getByRole("link", { name: "Sucursales" })).toHaveAttribute(
    "href",
    "/branches",
  );
  await expect(crumb).toContainText(BRANCH);
  await expect(page.getByRole("heading", { level: 1, name: "Horario de atención" })).toBeVisible();
  await expect(page.getByText("Hora de Managua (UTC−6)", { exact: true })).toBeVisible();
  await expect(page.getByText("6 días · 50 h por semana", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Editar horario" })).toBeVisible();
  await expect(page.getByText("Volver a sucursales")).toHaveCount(0);
  await expect(page.getByText("Solo lectura", { exact: true })).toHaveCount(0);

  // AC5: hours on the axis without ":00", no day label over it, Monday's figures and first block, Sunday closed, legend.
  const ticks = await timeline(page).locator("[data-hour]").allTextContents();
  expect(ticks.map(collapsed)).toEqual(AXIS);
  const axis = page.getByTestId("schedule-axis");
  for (const day of DAYS) await expect(axis).not.toContainText(day);
  const monday = timeline(page).getByRole("group", { name: "Lunes", exact: true });
  await expect(monday).toContainText("9 h · 2 franjas");
  const first = block(page, "Lunes", "8:00 a. m. – 12:00 p. m.");
  await expect(first).toContainText("8:00 – 12:00 p. m.");
  await expect(first).toContainText("4 h");
  await expect(timeline(page).getByRole("group", { name: "Sábado", exact: true })).toContainText(
    "5 h · 1 franja",
  );
  await expect(timeline(page).getByRole("group", { name: "Domingo", exact: true })).toContainText(
    "Cerrado",
  );
  await expect(timeline(page).getByRole("article").filter({ hasText: "Cerrado" })).toHaveCount(1);
  const legend = page.getByRole("list", { name: "Leyenda" });
  await expect(legend.getByRole("listitem")).toHaveText(["Abierto", "Cerrado"]);
  await settledShot(page, testInfo, "m2.10-04-horario-lectura-gerente");

  // AC6: at 1280 and 1600 px the end of 9 p. m. is the grid's right edge, with no horizontal scroll and no empty width.
  for (const width of [1280, 1600]) {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 900 });
    // The calendar lays its rows out again a frame after the resize: measure once the body has caught up.
    await expect
      .poll(
        async () => {
          const { viewport, bodyRight, gridRight } = await gridMeasure(page);
          return viewport === width && Math.abs(bodyRight - gridRight) <= 1;
        },
        { message: `layout at ${width}` },
      )
      .toBe(true);
    const measure = await gridMeasure(page);
    await testInfo.attach(`ac6-${width}`, { body: JSON.stringify(measure, null, 2) });
    expect(
      Math.abs(measure.endOf9pm - measure.gridRight),
      "9 p. m. ends at the grid's edge",
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(measure.trackRight - measure.gridRight),
      "the axis fills the grid",
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(measure.bodyRight - measure.gridRight),
      "the rows fill the grid",
    ).toBeLessThanOrEqual(1);
    expect(measure.gridScroll.scrollWidth).toBeLessThanOrEqual(measure.gridScroll.clientWidth);
    // The calendar's own box never scrolls sideways (it clips), whatever sub-pixel rounding its body has.
    expect(measure.calendarScroll.overflowX).toBe("hidden");
    expect(
      await horizontalOverflow(page),
      "no horizontal scroll on the page or the sheet",
    ).toBeLessThanOrEqual(0);
    await settledShot(page, testInfo, `m2.10-06-horario-ancho-${width}`);
  }
  expect(problems).toEqual([]);
});

test("AC8/AC10/AC11: la edición con interruptores, el popover y el fantasma punteado al arrastrar", async ({
  page,
}, testInfo) => {
  const problems = watch(page);
  await openPrototypeWeek(page);
  await page.getByRole("button", { name: "Editar horario" }).click();

  // AC8: switches, copy buttons, handles, hint, legend, the copy-Monday action and the fixed footer, still clean.
  for (const day of DAYS) {
    const lower = day.toLowerCase();
    await expect(page.getByRole("switch", { name: `Abierto el ${lower}` })).toBeVisible();
    await expect(page.getByRole("button", { name: `Copiar ${lower} a otros días` })).toBeVisible();
  }
  await expect(page.getByRole("switch", { name: "Abierto el domingo" })).not.toBeChecked();
  await expect(page.getByRole("switch", { name: "Abierto el sábado" })).toBeChecked();
  await expect(timeline(page).locator(".ec-resizer").first()).toBeAttached();
  await expect(
    page.getByText(
      "Arrastre en un día vacío para crear una franja; arrastre los bordes para ajustarla.",
    ),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Copiar lunes a lunes–viernes" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Leyenda" }).getByRole("listitem")).toHaveText([
    "Abierto",
    "Cerrado",
    "Franja nueva al arrastrar",
  ]);
  await expect(page.getByRole("button", { name: "Descartar" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Guardar horario" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Editar horario" })).toHaveCount(0);
  await expect(page.getByText("Cambios sin guardar")).toHaveCount(0);

  // AC10: the block opens its popover, as in the prototype (Tuesday afternoon).
  await block(page, "Martes", "1:00 p. m. – 6:00 p. m.").click();
  const popover = page.getByRole("dialog", { name: "Editar franja" });
  await expect(popover.getByLabel("Desde")).toHaveValue(/^1:00\sp\.\sm\./);
  await expect(popover.getByLabel("Hasta")).toHaveValue(/^6:00\sp\.\sm\./);
  await expect(popover.getByRole("button", { name: "Quitar franja" })).toBeVisible();
  await expect(popover.getByRole("button", { name: "Listo" })).toBeVisible();
  await settledShot(page, testInfo, "m2.10-10-horario-popover");

  // «Listo» applies the range and closes; that first change shows the unsaved mark (AC8).
  await popover.getByLabel("Hasta").fill("17:00");
  await popover.getByRole("button", { name: "Listo" }).click();
  await expect(popover).toHaveCount(0);
  await expect(block(page, "Martes", "1:00 p. m. – 5:00 p. m.")).toBeVisible();
  await expect(page.getByText("Cambios sin guardar")).toBeVisible();
  await settledShot(page, testInfo, "m2.10-08-horario-edicion-cambios");

  // «Quitar franja» removes the block: Tuesday afternoon is empty again for the drag.
  await block(page, "Martes", "1:00 p. m. – 5:00 p. m.").click();
  await popover.getByRole("button", { name: "Quitar franja" }).click();
  await expect(popover).toHaveCount(0);
  await expect(timeline(page).getByRole("button", { name: /^Martes, / })).toHaveCount(1);

  // AC11: a real drag over Tuesday from 2:00 to 5:00 p. m. The grid snaps to 15 minutes and the selection includes the
  // slot under the pointer, so the pointer is released inside the 4:45-5:00 slot (at 4:52) for the range to end at 5:00.
  const y = await rowMiddle(page, "Martes");
  const fourPm = await hourEdge(page, "16:00");
  const hourWidth = (await hourEdge(page, "17:00")) - fourPm;
  await page.mouse.move((await hourEdge(page, "14:00")) + 4, y);
  await page.mouse.down();
  await page.mouse.move(fourPm + (hourWidth * 52) / 60, y, { steps: 12 });
  const ghost = timeline(page).locator(".schedule-ghost");
  await expect(ghost).toBeVisible();
  expect(collapsed((await ghost.textContent()) ?? "")).toBe("2:00 – 5:00 p. m.");
  await expect(ghost.locator("svg")).toHaveCount(1);
  expect(await ghost.evaluate((element) => getComputedStyle(element).borderStyle)).toBe("dashed");
  await settledShot(page, testInfo, "m2.10-11-horario-fantasma-arrastre");
  await page.mouse.up();
  const drawn = block(page, "Martes", "2:00 p. m. – 5:00 p. m.");
  await expect(drawn).toBeVisible();
  await expect(drawn).toContainText("2:00 – 5:00 p. m.");
  await expect(drawn).toContainText("3 h");
  await expect(timeline(page).getByRole("group", { name: "Martes", exact: true })).toContainText(
    "7 h · 2 franjas",
  );
  await settledShot(page, testInfo, "m2.10-11b-horario-bloque-arrastrado");

  // Discarding leaves the saved week untouched.
  await page.getByRole("button", { name: "Descartar" }).click();
  await expect(page.getByRole("button", { name: "Editar horario" })).toBeVisible();
  await expect(block(page, "Martes", "1:00 p. m. – 6:00 p. m.")).toBeVisible();
  await expect(blocks(page)).toHaveCount(11);
  expect(problems).toEqual([]);
});

test("AC9: apagar el sábado, copiar lunes a lunes–viernes y guardar deja el sábado «Cerrado»", async ({
  page,
}, testInfo) => {
  const problems = watch(page);
  await openPrototypeWeek(page);
  try {
    await page.getByRole("button", { name: "Editar horario" }).click();
    await page.getByRole("switch", { name: "Abierto el sábado" }).click();
    await expect(page.getByRole("switch", { name: "Abierto el sábado" })).not.toBeChecked();
    await page.getByRole("button", { name: "Copiar lunes a lunes–viernes" }).click();
    await settledShot(page, testInfo, "m2.10-09a-horario-sabado-apagado");

    const saved = page.waitForResponse(
      (response) => response.request().method() === "PUT" && response.url().includes("/schedule"),
    );
    await page.getByRole("button", { name: "Guardar horario" }).click();
    const response = await saved;
    expect(response.status()).toBe(200);
    const sent = (response.request().postDataJSON() as { slots: Slot[] }).slots;
    expect(sorted(sent)).toEqual(sorted(WEEKDAYS));

    // Back to reading, with Saturday as a closed band like Sunday.
    await expect(page.getByRole("button", { name: "Editar horario" })).toBeVisible();
    await expect(page.getByText("Cambios sin guardar")).toHaveCount(0);
    await expect(timeline(page).getByRole("group", { name: "Sábado", exact: true })).toContainText(
      "Cerrado",
    );
    await expect(timeline(page).getByRole("article").filter({ hasText: "Cerrado" })).toHaveCount(2);
    await expect(page.getByText("5 días · 45 h por semana", { exact: true })).toBeVisible();
    await settledShot(page, testInfo, "m2.10-09b-horario-sabado-cerrado");
    expect(problems).toEqual([]);
  } finally {
    await setWeek(page, PROTOTYPE_WEEK);
  }
});

test("AC7: la recepción lee el horario con «Solo lectura» y sin «Editar horario»", async ({
  page,
}, testInfo) => {
  const problems = watch(page);
  await signIn(page, RECEPTION);
  await expect(nav(page)).toBeVisible();
  await nav(page).getByRole("link", { name: "Sucursales" }).click();
  await page.getByRole("link", { name: "Horario de Sucursal Centro", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Horario de atención" })).toBeVisible();
  await foldMenu(page);
  await expect(page.getByText("Solo lectura", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Editar horario" })).toHaveCount(0);
  await expect(page.getByRole("switch")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Ruta" })).toContainText("Sucursal Centro");
  await expect(blocks(page).first()).toBeVisible();
  await settledShot(page, testInfo, "m2.10-07-horario-lectura-recepcion");
  expect(problems).toEqual([]);
});

test("AC16/AC12/AC13/AC1: crea el profesional, usa el horario de la sucursal y su detalle lo resume por día", async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  const problems = watch(page);
  await signIn(page, CLINIC_MANAGER);
  await expect(nav(page)).toBeVisible();
  await nav(page).getByRole("link", { name: "Profesionales" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Profesionales" })).toBeVisible();
  await foldMenu(page);

  // AC16, step 1: "+" avatar, title and subtitle, and the button that creates.
  await page.getByRole("button", { name: "Nuevo profesional" }).click();
  const create = page.getByRole("dialog", { name: "Nuevo profesional" });
  const avatar = (dialog: Locator) => dialog.locator('[data-slot="form-dialog-avatar"]');
  await expect(avatar(create).locator("svg")).toHaveCount(1);
  await expect(create.getByText("Empiece por sus datos; lo demás puede esperar.")).toBeVisible();
  const steps = (dialog: Locator) =>
    dialog.getByRole("list", { name: "Pasos" }).getByRole("listitem");
  await expect(steps(create)).toHaveText([
    /^1\s*Perfil$/,
    /^2\s*Servicios$/,
    /^3\s*Sucursal y horario$/,
    /^4\s*Ausencias$/,
  ]);
  await expect(
    create.getByText("Paso 1 de 4. Al continuar, el profesional queda creado."),
  ).toBeVisible();
  await expect(create.getByRole("button", { name: "Crear y continuar" })).toBeVisible();
  await settledShot(page, testInfo, "m2.10-16a-profesional-paso-1");

  await create.getByLabel("Nombre para mostrar").fill(professionalName);
  const created = page.waitForResponse(
    (response) => response.request().method() === "POST" && /\/professionals$/.test(response.url()),
  );
  await create.getByRole("button", { name: "Crear y continuar" }).click();
  expect((await created).status()).toBe(201);
  const dialog = page.getByRole("dialog", { name: professionalName });
  await expect(dialog.locator('li[aria-current="step"]')).toContainText("Servicios");
  await dialog.getByRole("button", { name: "Omitir por ahora" }).click();
  await expect(dialog.locator('li[aria-current="step"]')).toContainText("Sucursal y horario");

  // AC16, step 3: initials, name and "created" subtitle; steps 1-2 done, 3 current, 4 pending; the footer.
  await expect(avatar(dialog)).toHaveText("Q");
  await expect(dialog.getByRole("heading", { level: 2, name: professionalName })).toBeVisible();
  await expect(
    dialog.getByText("Creado. Complete lo que falta para poder agendarle."),
  ).toBeVisible();
  const states = await steps(dialog).evaluateAll((items) =>
    items.map((item) => item.getAttribute("data-state")),
  );
  expect(states).toEqual(["done", "done", "current", "pending"]);
  await expect(dialog.getByText("Paso 3 de 4. Puede completarlo después.")).toBeVisible();
  for (const name of ["Omitir por ahora", "Atrás", "Guardar y continuar"]) {
    await expect(dialog.getByRole("button", { name })).toBeVisible();
  }

  // AC12: branches as toggle chips; picking one assigns it and shows its schedule as a list, with no hour grid.
  const branches = dialog.getByRole("group", { name: "Sucursales donde atiende" });
  const chip = branches.getByRole("button", { name: BRANCH, exact: true });
  await expect(chip).toHaveAttribute("aria-pressed", "false");
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(
    dialog.getByRole("heading", { level: 3, name: `Horario semanal en ${BRANCH}` }),
  ).toBeVisible();
  await expect(dialog.getByText("Hora de Managua", { exact: true })).toBeVisible();
  const useBranch = dialog.getByRole("button", { name: "Usar horario de la sucursal" });
  await expect(useBranch).toBeVisible();
  for (const day of DAYS) {
    const row = dialog.getByRole("group", { name: day, exact: true });
    await expect(
      row.getByRole("switch", { name: `Atiende el ${day.toLowerCase()}` }),
    ).not.toBeChecked();
    await expect(row).toContainText("No atiende");
  }

  // AC13: the branch's week replaces the empty one (no confirmation: there was nothing to replace).
  await useBranch.click();
  const monday = dialog.getByRole("group", { name: "Lunes", exact: true });
  await expect(monday.getByRole("switch", { name: "Atiende el lunes" })).toBeChecked();
  const from = monday.getByRole("combobox", { name: "Lunes: desde" });
  const to = monday.getByRole("combobox", { name: "Lunes: hasta" });
  await expect(from.nth(0)).toHaveValue(/^8:00\sa\.\sm\.$/);
  await expect(to.nth(0)).toHaveValue(/^12:00\sp\.\sm\.$/);
  await expect(from.nth(1)).toHaveValue(/^1:00\sp\.\sm\.$/);
  await expect(to.nth(1)).toHaveValue(/^6:00\sp\.\sm\.$/);
  await expect(monday.getByRole("button", { name: "Quitar franja" })).toHaveCount(2);
  await expect(monday.getByRole("button", { name: "Agregar franja" })).toHaveCount(1);
  const sunday = dialog.getByRole("group", { name: "Domingo", exact: true });
  await expect(sunday).toContainText("No atiende");
  await expect(sunday.getByRole("button", { name: "Agregar franja" })).toHaveCount(0);
  await expect(dialog.locator('[data-slot="schedule-timeline"]')).toHaveCount(0);
  const sideways = await dialog.evaluate(
    (element) =>
      [...element.querySelectorAll<HTMLElement>("*")].filter(
        (node) =>
          node.scrollWidth > node.clientWidth + 1 &&
          /auto|scroll/.test(getComputedStyle(node).overflowX),
      ).length,
  );
  expect(sideways, "nothing in the modal scrolls sideways").toBe(0);
  await settledShot(page, testInfo, "m2.10-12-profesional-paso-3-sucursal-y-horario");

  const put = page.waitForResponse(
    (response) =>
      response.request().method() === "PUT" &&
      /\/professionals\/[^/]+\/schedule$/.test(response.url()),
  );
  await dialog.getByRole("button", { name: "Guardar y continuar" }).click();
  const response = await put;
  expect(response.status()).toBe(200);
  expect(sorted((response.request().postDataJSON() as { slots: Slot[] }).slots)).toEqual(
    sorted(PROTOTYPE_WEEK),
  );

  // AC16, step 4: the last button finishes.
  await expect(dialog.locator('li[aria-current="step"]')).toContainText("Ausencias");
  await expect(dialog.getByText("Paso 4 de 4. Puede completarlo después.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Terminar" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Omitir por ahora" })).toHaveCount(0);
  await settledShot(page, testInfo, "m2.10-16b-profesional-paso-4");
  await dialog.getByRole("button", { name: "Terminar" }).click();
  await expect(dialog).toHaveCount(0);

  // AC1: in the branch's context the detail is the compact card with the week summed up by day.
  try {
    await switchBranch(page, BRANCH);
    await page.getByRole("button", { name: `Ver ${professionalName}` }).click();
    const card = page.getByRole("complementary", { name: professionalName });
    const week = card.getByRole("region", { name: "Horario semanal" });
    await expect(week.getByRole("term")).toHaveText(["Lun–Vie:", "Sáb:", "Dom:"]);
    await expect(week.getByRole("definition")).toHaveText([
      /^8:00\sa\.\sm\.\s–\s12:00\sp\.\sm\.,\s1:00\sp\.\sm\.\s–\s6:00\sp\.\sm\.$/,
      /^8:00\sa\.\sm\.\s–\s1:00\sp\.\sm\.$/,
      "Cerrado",
    ]);
    await expect(card.locator('[data-slot="schedule-timeline"]')).toHaveCount(0);
    await expect(card.getByText("Activo", { exact: true })).toBeVisible();
    await expect(card.getByRole("button", { name: "Editar profesional" })).toBeVisible();
    const row = page
      .getByRole("row")
      .filter({ has: page.getByRole("button", { name: `Ver ${professionalName}` }) });
    await expect(row).toHaveAttribute("aria-current", "true");
    const box = (await card.boundingBox())!;
    expect(box.height, "compact: as tall as its content").toBeLessThan(600);
    await settledShot(page, testInfo, "m2.10-01-catalogo-profesional-detalle");
    await card.getByRole("button", { name: "Cerrar el panel" }).click();
    await expect(row).not.toHaveAttribute("aria-current", "true");
  } finally {
    await switchBranch(page, ALL_BRANCHES);
  }
  expect(problems).toEqual([]);
});

test("AC3 y regresión: el detalle del servicio resalta su fila; el modal de servicio no lleva avatar", async ({
  page,
}, testInfo) => {
  const problems = watch(page);
  await signIn(page, CLINIC_MANAGER);
  await expect(nav(page)).toBeVisible();
  await nav(page).getByRole("link", { name: "Servicios" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Servicios" })).toBeVisible();

  const row = page
    .getByRole("row")
    .filter({ has: page.getByRole("button", { name: "Ver Limpieza dental" }) });
  await expect(row).not.toHaveAttribute("aria-current", "true");
  await page.getByRole("button", { name: "Ver Limpieza dental" }).click();
  const card = page.getByRole("complementary", { name: "Limpieza dental" });
  await expect(card).toBeVisible();
  await expect(row).toHaveAttribute("aria-current", "true");
  await expect(card.getByRole("term")).toContainText(["Duración", "Precio"]);
  await expect(card.getByText(/^Lo prestan: /)).toBeVisible();
  await expect(card.getByRole("button", { name: "Editar servicio" })).toBeVisible();
  await settledShot(page, testInfo, "m2.10-03-catalogo-servicio-detalle");
  await card.getByRole("button", { name: "Cerrar el panel" }).click();
  await expect(card).toHaveCount(0);
  await expect(row).not.toHaveAttribute("aria-current", "true");

  // FormDialog without `leading`: the service modal keeps its plain header.
  await page.getByRole("button", { name: "Nuevo servicio" }).click();
  const dialog = page.getByRole("dialog", { name: "Nuevo servicio" });
  await expect(dialog.getByLabel("Nombre")).toBeVisible();
  await expect(dialog.locator('[data-slot="form-dialog-avatar"]')).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Crear servicio" })).toBeVisible();
  await settledShot(page, testInfo, "m2.10-90-regresion-modal-servicio");
  await dialog.getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("AC2/AC15: un recurso sin franjas dice «Sin horario» y su modal edita el horario en lista", async ({
  page,
}, testInfo) => {
  const problems = watch(page);
  await signIn(page, CLINIC_MANAGER);
  await expect(nav(page)).toBeVisible();
  await switchBranch(page, CLINIC_BRANCH);
  try {
    await nav(page).getByRole("link", { name: "Recursos" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Recursos" })).toBeVisible();
    await page.getByRole("button", { name: "Ver Sillón 1" }).click();
    const card = page.getByRole("complementary", { name: "Sillón 1" });
    const week = card.getByRole("region", { name: "Horario semanal" });
    await expect(week.getByText("Sin horario", { exact: true })).toBeVisible();
    await expect(week.getByText("Cerrado")).toHaveCount(0);
    await expect(week.getByRole("term")).toHaveCount(0);
    await settledShot(page, testInfo, "m2.10-02-catalogo-recurso-sin-horario");

    await card.getByRole("button", { name: "Editar recurso" }).click();
    const dialog = page.getByRole("dialog", { name: "Sillón 1" });
    await dialog.getByRole("tab", { name: "Horario" }).click();
    await expect(
      dialog.getByRole("heading", { level: 3, name: `Horario semanal en ${CLINIC_BRANCH}` }),
    ).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Usar horario de la sucursal" })).toBeVisible();
    for (const day of DAYS) {
      await expect(
        dialog.getByRole("group", { name: day, exact: true }).getByRole("switch", {
          name: `Atiende el ${day.toLowerCase()}`,
        }),
      ).toBeVisible();
    }
    await expect(dialog.locator('[data-slot="schedule-timeline"]')).toHaveCount(0);
    await settledShot(page, testInfo, "m2.10-15-recurso-modal-horario");
    await dialog.getByRole("button", { name: "Cerrar", exact: true }).click();
    await expect(dialog).toHaveCount(0);
  } finally {
    await switchBranch(page, ALL_BRANCHES);
  }
  expect(problems).toEqual([]);
});

test("AC18/AC17: la ficha del cliente nuevo y, con citas, la ficha completa", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const problems = watch(page);
  const day = nextWorkingDay();
  await signIn(page, RECEPTION);
  await expect(nav(page)).toBeVisible();
  await foldMenu(page);

  // Regression: the customer modal keeps its plain header (FormDialog without `leading`).
  await nav(page).getByRole("link", { name: "Clientes" }).click();
  await page.getByRole("button", { name: "Nuevo cliente" }).click();
  const dialog = page.getByRole("dialog", { name: "Nuevo cliente" });
  await expect(dialog.getByLabel("Nombre completo")).toBeVisible();
  await expect(dialog.locator('[data-slot="form-dialog-avatar"]')).toHaveCount(0);
  await settledShot(page, testInfo, "m2.10-91-regresion-modal-cliente");

  await dialog.getByLabel("Nombre completo").fill(customerName);
  await dialog.getByLabel("Teléfono").fill(customerPhone);
  const created = page.waitForResponse(
    (response) => response.request().method() === "POST" && /\/customers$/.test(response.url()),
  );
  await dialog.getByRole("button", { name: "Guardar cliente" }).click();
  const createdResponse = await created;
  expect(createdResponse.status()).toBe(201);
  const customerUrl = `${new URL(createdResponse.url()).pathname}/${(await createdResponse.json()).data.id}`;

  try {
    // AC18: the brand-new customer.
    await expect(page.getByRole("heading", { level: 1, name: customerName })).toBeVisible();
    await expect(page.getByText("Nuevo", { exact: true })).toBeVisible();
    await expect(page.getByText(/^Creado hoy, \d{1,2}:\d{2}\s[ap]\.\s?m\.$/)).toBeVisible();
    const history = page.getByRole("region", { name: "Citas", exact: true });
    await expect(history.getByText("Ninguna todavía en Sucursal Centro")).toBeVisible();
    await expect(history.getByText("Agende su primera cita")).toBeVisible();
    await expect(history.getByRole("link", { name: "Agendar cita" })).toBeVisible();
    await expect(history.getByRole("tablist")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Resumen de citas" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Aceptó por/ })).toHaveCount(0);
    await expect(page.getByText("Completar la ficha")).toHaveCount(0);
    await expect(page.getByText("Sin recordatorios", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /Agregar correo/ })).toBeVisible();
    await settledShot(page, testInfo, "m2.10-18-ficha-cliente-nuevo");

    // Three appointments on the next working day; one is cancelled, which makes it a past one.
    await page.goto(`/agenda?date=${day}`);
    await expect(page.getByRole("heading", { level: 1, name: /Agenda del/ })).toBeVisible();
    for (const [professional, service] of [
      [DON_EFRAIN, "Corte clásico"],
      [RAMIRO, "Afeitado clásico"],
      [DON_EFRAIN, "Corte y barba"],
    ] as const) {
      const before = await page.getByRole("button", { name: new RegExp(customerName) }).count();
      const booking = await startBooking(page, professional, service);
      await freeTimes(page).first().click();
      await booking.getByLabel("Buscar cliente").fill(customerPhone);
      await booking.getByRole("button", { name: new RegExp(customerName) }).click();
      await sidePanel(page, "Nueva cita").getByRole("button", { name: "Confirmar cita" }).click();
      await expect(page.getByRole("button", { name: new RegExp(customerName) })).toHaveCount(
        before + 1,
      );
    }
    await cancelOne(page);

    await page.goto(customerUrl.replace(/^.*\/customers\//, "/customers/"));
    await expect(page.getByRole("heading", { level: 1, name: customerName })).toBeVisible();

    // AC17: header chips and actions, four figures, the next-visit band, the history by month and the side cards.
    await expect(page.getByRole("link", { name: /\+505/ })).toHaveAttribute("href", /^tel:\+505/);
    await expect(page.getByText("Sin recordatorios", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Editar datos" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Nueva cita" })).toBeVisible();
    const stats = page.getByRole("region", { name: "Resumen de citas" });
    await expect(stats.getByRole("term")).toHaveText([
      "Citas",
      "Asistió",
      "No asistió",
      "Última visita",
    ]);
    await expect(stats.getByRole("definition").first()).toHaveText("3");
    const next = page.getByRole("region", { name: "Próxima cita" });
    await expect(next).toContainText(/Próxima cita · /);
    // Which booking comes first depends on each barber's free times today.
    await expect(next).toContainText(/Corte clásico|Afeitado clásico|Corte y barba/);
    await expect(next).toContainText(new RegExp(`${DON_EFRAIN}|${RAMIRO}`));
    await expect(next.getByRole("link", { name: "Reprogramar" })).toBeVisible();
    await expect(next.getByRole("link", { name: "Cancelar" })).toBeVisible();
    const tabs = history.getByRole("tablist", { name: "Filtrar citas" });
    await expect(tabs.getByRole("tab")).toHaveText(["Próximas · 2", "Pasadas · 1"]);
    await expect(tabs.getByRole("tab", { name: "Próximas · 2" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(history.getByRole("listitem")).toHaveCount(2);
    const notes = page.getByRole("region", { name: "Notas del negocio" });
    await expect(notes.getByRole("button", { name: "Editar notas" })).toBeVisible();
    const reminders = page.getByRole("region", { name: "Recordatorios" });
    await expect(reminders.getByText("Sin consentimiento")).toHaveCount(2);
    await settledShot(page, testInfo, "m2.10-17a-ficha-cliente-proximas");

    await tabs.getByRole("tab", { name: "Pasadas · 1" }).click();
    await expect(history.getByRole("listitem")).toHaveCount(1);
    await expect(history.getByRole("listitem")).toContainText("Cancelada");
    await settledShot(page, testInfo, "m2.10-17b-ficha-cliente-pasadas");
    expect(problems).toEqual([]);
  } finally {
    // Cancels what is left of the run and archives the customer through the API's own action.
    await page.goto(`/agenda?date=${day}`);
    await page
      .getByText(/\d{1,2}(:\d{2})?\sa\.\sm\./)
      .filter({ visible: true })
      .first()
      .waitFor();
    while ((await page.getByRole("button", { name: new RegExp(customerName) }).count()) > 0) {
      await cancelOne(page);
    }
    const session = await brandSession(page);
    const archived = await page.request.delete(customerUrl, {
      headers: { "X-CSRF-Token": session.csrf },
    });
    expect(archived.status(), "archiving the customer").toBe(204);
  }
});

/** Cancels one of the run's appointments on the agenda on screen (the customer has several, so the first card). */
async function cancelOne(page: Page) {
  const close = page.getByRole("button", { name: /^Cerrar (panel|detalle|próximas llegadas)$/ });
  if (await close.isVisible()) await close.click();
  const cards = page.getByRole("button", { name: new RegExp(customerName) });
  const before = await cards.count();
  await cards.first().click();
  const panel = sidePanel(page, customerName);
  await panel.getByRole("button", { name: "Más acciones" }).click();
  await page.getByRole("menuitem", { name: "Cancelar cita" }).click();
  await panel.getByRole("combobox", { name: "Motivo" }).click();
  await page.getByRole("option", { name: "Decisión del negocio" }).click();
  await panel.getByRole("button", { name: "Confirmar cancelación" }).click();
  await expect(cards).toHaveCount(before - 1);
}
