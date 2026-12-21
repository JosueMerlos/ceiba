import { useState } from "react";
import { catalogStatusOf, type CatalogFilter } from "../api/shared";

/**
 * The open record (a link, or one whose state just changed) may live under another filter than the list shows: the
 * list moves to the record's filter so its detail stays open. Adjusted during render, once per record and state, so the
 * person can still change the filter afterwards.
 */
export function useFollowLinkedFilter(
  linkedId: string | undefined,
  linked: { archived_at: string | null; active: boolean } | undefined,
  filters: readonly CatalogFilter[],
  setFilter: (filter: CatalogFilter) => void,
) {
  const [followed, setFollowed] = useState<string | undefined>();
  const status = linked ? catalogStatusOf(linked) : undefined;
  const key = `${linkedId}:${status}`;
  if (status && filters.includes(status) && followed !== key) {
    setFollowed(key);
    setFilter(status);
  }
}
