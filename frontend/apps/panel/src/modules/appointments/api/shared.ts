import type { components } from "@ceiba/api-client";
import { useMe } from "../../../platform/me/me-provider";

type Schemas = components["schemas"];
export type WeeklyScheduleSlot = Schemas["WeeklyScheduleSlot"];
export type WeeklyScheduleInput = Schemas["WeeklyScheduleInput"];
export type TimeOff = Schemas["TimeOff"];
export type TimeOffInput = Schemas["TimeOffInput"];

// The contract declares X-CSRF-Token as required; the client middleware replaces this with the real token.
export const CSRF = { "X-CSRF-Token": "" };
export const LIST_PAGE = { limit: 100 };
export const APPOINTMENTS_BASE =
  "/api/v1/organizations/{organization_id}/companies/{company_id}/appointments";

/** The catalogs whose records are paused, archived and restored the same way. */
export type CatalogEntity = "services" | "professionals" | "resources";

/** Which records a catalog list shows: paused is "not archived and not active"; archived ignores `active`. */
export type CatalogFilter = "active" | "paused" | "archived";

export const CATALOG_FILTERS: readonly CatalogFilter[] = ["active", "paused", "archived"];

/** The list's query for each filter, the same in every catalog. */
export const CATALOG_FILTER_QUERY: Record<CatalogFilter, { archived: boolean; active?: boolean }> =
  {
    active: { archived: false, active: true },
    paused: { archived: false, active: false },
    archived: { archived: true },
  };

/** Where a record of a catalog lives among the filters. */
export const catalogStatusOf = (item: {
  archived_at: string | null;
  active: boolean;
}): CatalogFilter => (item.archived_at ? "archived" : item.active ? "active" : "paused");

interface Page<T> {
  data: T[];
  page: { has_more: boolean; next_cursor?: string | null };
}

/** Walks every page of a list: the API caps a page at 100 and a screen may need the whole list. */
export async function allPages<T>(
  fetchPage: (query: { limit: number; after?: string }) => Promise<Page<T>>,
) {
  const rows: T[] = [];
  let after: string | undefined;
  for (;;) {
    const { data, page } = await fetchPage({ ...LIST_PAGE, ...(after ? { after } : {}) });
    rows.push(...data);
    if (!page.has_more || !page.next_cursor) return rows;
    after = page.next_cursor;
  }
}

/** Organization and company the catalog belongs to: always the working context from /me, never from the URL. */
export type CatalogScope = ReturnType<typeof useCatalogScope>;

export function useCatalogScope() {
  const { context } = useMe();
  if (!context.organization || !context.company) {
    throw new Error("El catálogo necesita una organización y una empresa en el contexto");
  }
  const organizationId = context.organization.id;
  const companyId = context.company.id;
  return {
    organizationId,
    companyId,
    currency: context.company.currency,
    path: { organization_id: organizationId, company_id: companyId },
  };
}

/**
 * Where a catalog record lives: the scope its archive ran in. Restoring it later («Deshacer») goes back there, even if the
 * working context changed since. `branchId` only for records that belong to a branch (resources).
 */
export interface CatalogPlace {
  path: CatalogScope["path"];
  branchId?: string;
}

/** A restore: from the current scope by default, or from the place the record was archived in. */
export interface RestoreTarget {
  id: string;
  at?: CatalogPlace;
}
