import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { QueryBoundary } from "../../../platform/ui/query-boundary";
import { useCompactScreen } from "../../../platform/ui/use-compact-screen";

/**
 * A catalog's list in its two presentations: rows or cards on a phone, the table on a computer. On a phone an open
 * detail takes the whole screen, so neither the header nor the list behind it is rendered.
 */
export function CatalogListLayout<T>({
  detailOpen,
  header,
  toolbar,
  query,
  isEmpty,
  empty,
  phone,
  computer,
}: {
  detailOpen: boolean;
  header: ReactNode;
  /** Filters: above the table on a computer; on a phone the rows carry them, and the empty state shows them above. */
  toolbar?: ReactNode;
  query: UseQueryResult<T>;
  isEmpty(data: T): boolean;
  empty: ReactNode;
  phone(data: T): ReactNode;
  computer(data: T): ReactNode;
}) {
  const compact = useCompactScreen();
  if (compact && detailOpen) return null;
  return (
    <>
      {header}
      {compact ? null : toolbar}
      <QueryBoundary
        query={query}
        isEmpty={isEmpty}
        empty={
          compact && toolbar ? (
            <>
              <div className="mb-3">{toolbar}</div>
              {empty}
            </>
          ) : (
            empty
          )
        }
      >
        {(data) => (compact ? phone(data) : computer(data))}
      </QueryBoundary>
    </>
  );
}
