import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { fillNewKey, KEYS_OWNER, openKeys, revokeAll, takeToken } from "../tests/api-keys-helpers";
import { horizontalOverflow, shot, signIn } from "../tests/helpers";

// One capture per board of the P6-ApiKeys designs, at 1440 and 390 px, from the real app.
test.describe.configure({ mode: "serial", timeout: 180_000 });

async function capture(page: Page, testInfo: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByText(/^Cargando/)).toHaveCount(0);
  await page.evaluate(() =>
    Promise.allSettled(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished),
    ),
  );
  expect(await horizontalOverflow(page), name).toBeLessThanOrEqual(0);
  // Toasts are transient and would cover the board.
  await expect(page.getByText("Clave revocada")).toHaveCount(0, { timeout: 15_000 });
  await shot(page, testInfo, name);
}

/** The measures the designs fix, printed beside the captures. */
function measure(page: Page) {
  return page.evaluate(() => {
    const style = (element: Element | null | undefined) => {
      if (!element) return null;
      const s = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      return `${Math.round(box.width)}x${Math.round(box.height)} font ${s.fontSize}/${s.fontWeight} radius ${s.borderTopLeftRadius} bg ${s.backgroundColor} color ${s.color} pad ${s.padding}`;
    };
    return {
      title: style(document.querySelector("h1")),
      dialog: style(document.querySelector('[role="dialog"], [role="alertdialog"]')),
      dialogTitle: style(document.querySelector('[role$="dialog"] h2')),
      create: style(document.querySelector('[aria-describedby="ak-tope"]')),
      chip: style(document.querySelector('[data-slot="badge"]')),
    };
  });
}

for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  test(`los tableros de claves de API a ${width} px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await signIn(page, KEYS_OWNER);
    await revokeAll(page);
    const collapse = page.getByRole("button", { name: "Contraer menú" });
    if (await collapse.isVisible()) await collapse.click();
    const log = async (board: string) => {
      process.stdout.write(`${width} ${board} ${JSON.stringify(await measure(page))}\n`);
      await capture(page, testInfo, `${width}-${board}`);
    };

    await log("vacia");
    await fillNewKey(page);
    await log("crear");
    await page.getByRole("button", { name: "Crear la clave" }).click();
    await takeToken(page, () => log("creada"));
    await openKeys(page);
    await log("una");

    await page.getByRole("button", { name: /^Rotar la clave/ }).click();
    await log("rotar");
    await page.getByRole("button", { name: "Rotar la clave", exact: true }).click();
    await takeToken(page);
    await openKeys(page);
    await log("dos");

    await page
      .getByRole("button", { name: /^Revocar la clave/ })
      .first()
      .click();
    await log("revocar");
    await page.keyboard.press("Escape");
    await revokeAll(page);
  });
}
