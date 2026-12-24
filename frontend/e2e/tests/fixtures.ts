// Every browser test also proves the Content-Security-Policy: a blocked resource fails it, in any context or tab.
import { expect, test as base, type BrowserContext } from "@playwright/test";

const violations: string[] = [];

export async function watchCsp(context: BrowserContext) {
  await context.exposeBinding("__cspViolation", (_source, text: string) => {
    violations.push(text);
  });
  await context.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      // Report-only policies (booking, back-office) are not judged here.
      if (event.disposition !== "enforce") return;
      (window as unknown as { __cspViolation: (text: string) => void }).__cspViolation(
        `${event.violatedDirective} ${event.blockedURI} en ${location.pathname}`,
      );
    });
  });
}

/** The violations seen so far, emptied: for the tests that provoke one on purpose. */
export const takeViolations = () => violations.splice(0);

export const test = base.extend<{ cspGuard: void }, { cspContexts: void }>({
  // Wraps `newContext`, which both the built-in `context` fixture and the specs that open a second browser go through.
  cspContexts: [
    async ({ browser }, use) => {
      const newContext = browser.newContext.bind(browser);
      browser.newContext = async (options) => {
        const context = await newContext(options);
        await watchCsp(context);
        return context;
      };
      await use();
      browser.newContext = newContext;
    },
    { scope: "worker", auto: true },
  ],
  cspGuard: [
    // Playwright reads the fixtures a test needs from this pattern, even when it needs none.
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      takeViolations();
      await use();
      expect(takeViolations(), "violaciones de la CSP").toEqual([]);
    },
    { auto: true },
  ],
});

export * from "@playwright/test";
export { expect };
