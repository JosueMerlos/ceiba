import { cleanup } from "@testing-library/react";
import { afterAll, afterEach, beforeAll } from "vitest";
import { server } from "./server";
import { installMatchMedia, resetWideScreen } from "./viewport";

// jsdom has no modal dialogs: open and close toggle the attribute and close fires the event, as a browser does.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  if (!this.hasAttribute("open")) return;
  this.removeAttribute("open");
  this.dispatchEvent(new Event("close"));
};

installMatchMedia();

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  cleanup();
  resetWideScreen();
  server.resetHandlers();
  document.documentElement.removeAttribute("style");
  document.head.querySelectorAll("link[rel~='icon']").forEach((link) => link.remove());
  window.history.pushState({}, "", "/");
});
afterAll(() => server.close());
