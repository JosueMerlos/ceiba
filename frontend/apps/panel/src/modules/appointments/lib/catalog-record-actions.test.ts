import { describe, expect, it, vi } from "vitest";
import { recordActions } from "./catalog-record-actions";

const labels = { edit: "Editar", archive: "Archivar", restore: "Restaurar" };
const current = {
  labels,
  archived: false,
  canEdit: true,
  canManage: true,
  restoring: false,
  onEdit: vi.fn(),
  onArchive: vi.fn(),
  onRestore: vi.fn(),
};

describe("recordActions", () => {
  it("un registro vigente: editar es la acción principal y archivar la secundaria de peligro", () => {
    const actions = recordActions(current);
    expect(actions.primary?.label).toBe("Editar");
    expect(actions.secondary).toMatchObject({ label: "Archivar", danger: true });
  });

  it("un archivado solo ofrece Restaurar, deshabilitado mientras restaura", () => {
    const actions = recordActions({ ...current, archived: true, restoring: true });
    expect(actions.primary).toMatchObject({ label: "Restaurar", disabled: true });
    expect(actions.secondary).toBeUndefined();
  });

  it("cada acción sale solo con su permiso", () => {
    expect(recordActions({ ...current, canManage: false })).not.toHaveProperty("secondary");
    expect(recordActions({ ...current, canEdit: false })).not.toHaveProperty("primary");
    expect(recordActions({ ...current, canEdit: false, canManage: false })).toEqual({});
    expect(recordActions({ ...current, archived: true, canManage: false })).toEqual({});
  });
});
