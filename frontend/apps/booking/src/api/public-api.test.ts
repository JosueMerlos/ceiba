import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "../test/fixtures";
import { server } from "../test/server";
import { fetchBookingPage } from "./public-api";

type Prefetched = { url: string; response: Promise<Response> };
const win = window as unknown as { __bookingPage?: Prefetched };
afterEach(() => delete win.__bookingPage);

describe("fetchBookingPage", () => {
  it("usa la respuesta que el arranque ya pidió para esta misma URL, sin otra petición", async () => {
    let requests = 0;
    server.use(
      http.get(
        "*/api/public/v1/c/estetica-rosa",
        () => (requests++, HttpResponse.json({ data: page })),
      ),
    );
    win.__bookingPage = {
      url: "/api/public/v1/c/estetica-rosa",
      response: Promise.resolve(Response.json({ data: page })),
    };

    const result = await fetchBookingPage("estetica-rosa");

    expect(result).toEqual({ status: "ready", page });
    expect(requests).toBe(0);
    expect(win.__bookingPage).toBeUndefined();
  });

  it("si lo pedido al arranque es de otra empresa, pide la suya", async () => {
    server.use(
      http.get("*/api/public/v1/c/estetica-rosa", () => HttpResponse.json({ data: page })),
    );
    win.__bookingPage = {
      url: "/api/public/v1/c/otra",
      response: Promise.resolve(Response.json({}, { status: 404 })),
    };

    expect(await fetchBookingPage("estetica-rosa")).toEqual({ status: "ready", page });
  });

  it("si lo pedido al arranque falló por la red, lo pide de nuevo", async () => {
    server.use(
      http.get("*/api/public/v1/c/estetica-rosa", () => HttpResponse.json({ data: page })),
    );
    win.__bookingPage = {
      url: "/api/public/v1/c/estetica-rosa",
      response: Promise.reject(new TypeError("offline")),
    };

    expect(await fetchBookingPage("estetica-rosa")).toEqual({ status: "ready", page });
  });
});
