import { expect, type Page } from "@playwright/test";

const MAILPIT_URL = process.env.E2E_MAILPIT_URL ?? "http://localhost:8025";

/** The first match of `link` in the newest mail to that address. */
async function mailedLink(page: Page, email: string, link: RegExp, what: string): Promise<string> {
  let path = "";
  await expect
    .poll(
      async () => {
        const found = await page.request.get(`${MAILPIT_URL}/api/v1/search`, {
          params: { query: `to:${email}` },
        });
        const [latest] = (await found.json()).messages as { ID: string }[];
        if (!latest) return "";
        const message = await page.request.get(`${MAILPIT_URL}/api/v1/message/${latest.ID}`);
        path = ((await message.json()).Text as string).match(link)?.[0] ?? "";
        return path;
      },
      { message: `correo de ${what} a ${email}`, timeout: 30_000 },
    )
    .not.toBe("");
  return path;
}

/**
 * The path of the invitation link sent to that address. Only the path is taken: the host in the mail is the one the
 * browser outside the Compose network uses.
 */
export const invitationPath = (page: Page, email: string) =>
  mailedLink(page, email, /\/invitacion\/[\w.-]+/, "invitación");

export const passwordResetPath = (page: Page, email: string) =>
  mailedLink(page, email, /\/restablecer#[\w-]+/, "restablecer");
