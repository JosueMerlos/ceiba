import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useOwnerHours } from "./use-owner-hours";

vi.mock("../api/catalog", () => ({
  useBranchWeek: () => ({
    status: "ready",
    slots: [{ weekday: 1, opens: "09:00", closes: "17:00" }],
  }),
}));

const hoursWith = (schedule: object) =>
  renderHook(() =>
    useOwnerHours({
      schedule: schedule as Parameters<typeof useOwnerHours>[0]["schedule"],
      branchId: "b1",
      ownerKind: "resource",
      enabled: true,
    }),
  ).result.current.status;

describe("useOwnerHours", () => {
  it("un refetch fallido conserva el horario que ya se había leído", () => {
    expect(hoursWith({ isError: true, data: { data: [] } })).toBe("ready");
  });

  it("sin horario leído, el fallo deja las horas como desconocidas", () => {
    expect(hoursWith({ isError: true, data: undefined })).toBe("unknown");
  });
});
