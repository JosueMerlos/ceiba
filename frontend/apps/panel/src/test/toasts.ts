import { screen, waitFor, within } from "@testing-library/react";
import { expect } from "vitest";

/**
 * The action button of the notice that says `message`. Notices outlive a test's render (Sonner keeps them in module
 * state until they time out), so a bare "Deshacer" may match one left by an earlier test.
 */
export async function toastAction(message: string, action: string) {
  const notice = (await screen.findByText(message)).closest<HTMLElement>("[data-sonner-toast]")!;
  return within(notice).getByRole("button", { name: action });
}

/**
 * The action button of the NEWEST notice that says `message`, once there are more than `before` of them: for a message an
 * earlier test may have left on screen too. Sonner lists the newest first.
 */
export async function newToastAction(message: string, action: string, before: number) {
  await waitFor(() => expect(screen.getAllByText(message)).toHaveLength(before + 1));
  const notice = screen.getAllByText(message)[0]!.closest<HTMLElement>("[data-sonner-toast]")!;
  return within(notice).getByRole("button", { name: action });
}
