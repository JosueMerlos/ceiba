import { ApiError, describeError } from "@ceiba/api-client";
import { createI18n } from "@ceiba/i18n";
import { describe, expect, it } from "vitest";

const problem = (status: number, code: string) => new ApiError(status, code, "Título del servidor");

describe("describeError", () => {
  it("traduce por code (nunca por el message del servidor)", async () => {
    const { t } = await createI18n();

    expect(describeError(problem(401, "auth.invalid_credentials"), t)).toBe(
      "El correo o la contraseña no son correctos.",
    );
    expect(describeError(problem(409, "slot.unavailable"), t)).toBe(
      "El horario ya no está disponible. Elija otro.",
    );
  });

  it("sin traducción para el code, cae al mensaje del estado HTTP", async () => {
    const { t } = await createI18n();

    expect(describeError(problem(409, "otra.cosa"), t)).toMatch(/cambió mientras trabajaba/);
    expect(describeError(problem(500, "http.500"), t)).toMatch(/Ocurrió un problema/);
    expect(describeError(problem(403, "x"), t)).toMatch(/permiso|rol/i);
  });

  it("un fallo de red habla de la conexión", async () => {
    const { t } = await createI18n();

    expect(describeError(new TypeError("Failed to fetch"), t)).toMatch(/conexión/);
  });
});
