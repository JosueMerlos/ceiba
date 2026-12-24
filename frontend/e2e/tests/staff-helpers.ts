import { createHmac } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { PASSWORD } from "./helpers";

export const BACKOFFICE_URL =
  process.env.PLAYWRIGHT_BACKOFFICE_URL ?? "http://admin.localhost:8080";

// The development operator of backend/db/seeds.rb.
export const STAFF_EMAIL = "operador@plataforma.ceiba.test";
const TOTP_SECRET = "CEIBADEMOSTAFFTOTP234567CEIBADEM";

const STEP_MS = 30_000;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Bytes(secret: string): Buffer {
  const bits = [...secret]
    .map((char) => BASE32.indexOf(char).toString(2).padStart(5, "0"))
    .join("");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
}

/** RFC 6238 code for now, of the development operator unless another secret is given. */
export function totpCode(secret = TOTP_SECRET): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / STEP_MS)));
  const digest = createHmac("sha1", base32Bytes(secret)).update(counter).digest();
  const offset = digest[digest.length - 1]! & 0xf;
  const number = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(number % 1_000_000).padStart(6, "0");
}

export async function submitStaffPassword(page: Page) {
  await page.goto(`${BACKOFFICE_URL}/login`);
  await page.getByLabel("Correo de trabajo").fill(STAFF_EMAIL);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Continuar" }).click();
}

/**
 * Types a code on the "verify" screen and waits for `home`. A code already used is rejected, and the last one used is not
 * remembered across runs or workers: on rejection it waits for the next 30 s step and tries once more.
 */
export async function submitTotp(page: Page, home: Locator, secret?: string) {
  const rejected = page.getByRole("alert");

  for (const attempt of [1, 2]) {
    await page.getByRole("textbox", { name: "Dígito 1" }).fill(totpCode(secret));
    await page.getByRole("button", { name: "Verificar y entrar" }).click();
    await expect(home.or(rejected)).toBeVisible();
    if (await home.isVisible()) return;
    if (attempt === 1) {
      // Waiting for the next code is not the test being slow.
      test.info().setTimeout(test.info().timeout + STEP_MS);
      await page.waitForTimeout(STEP_MS - (Date.now() % STEP_MS) + 500);
    }
  }
  await expect(home).toBeVisible();
}

/** Signs the development operator in. */
export async function signInStaff(page: Page) {
  await submitStaffPassword(page);
  await submitTotp(page, page.getByRole("heading", { name: "Organizaciones", level: 1 }));
}
