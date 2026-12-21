import { screen, within } from "@testing-library/react";

/**
 * The action button of the notice that says `message`. Notices outlive a test's render (Sonner keeps them in module
 * state until they time out), so a bare "Deshacer" may match one left by an earlier test.
 */
export async function toastAction(message: string, action: string) {
  const notice = (await screen.findByText(message)).closest<HTMLElement>("[data-sonner-toast]")!;
  return within(notice).getByRole("button", { name: action });
}
