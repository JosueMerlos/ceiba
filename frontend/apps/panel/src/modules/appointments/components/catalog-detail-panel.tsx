import { Button, cn } from "@ceiba/ui";
import type { ComponentProps, ReactNode } from "react";
import { CatalogAside } from "./catalog-aside";

export interface CatalogDetail {
  label: string;
  value: ReactNode;
  /** Takes the card's whole width: for values that are a list of names rather than a figure. */
  wide?: boolean;
}

interface CatalogDetailPanelProps {
  id: string;
  title: string;
  /** One line under the name: a service's category, a professional's status, a resource's kind. */
  subtitle?: ReactNode;
  onClose(): void;
  /** The entity's facts, read only, as tiles. Facts that say nothing (a zero, the usual status) are left out. */
  details: readonly CatalogDetail[];
  /** Whatever the role may do from here (edit, restore): a `CatalogPanelAction`; absent for whoever only reads. */
  footer?: ReactNode;
  /** Sections below the facts: who provides it, hours, absences, the branch's own values. */
  children?: ReactNode;
}

/** Floating read view of one catalog row. Editing never happens here: it opens the entity's modal. */
export function CatalogDetailPanel({
  id,
  title,
  subtitle,
  onClose,
  details,
  footer,
  children,
}: CatalogDetailPanelProps) {
  return (
    <CatalogAside id={id} title={title} subtitle={subtitle} onClose={onClose} footer={footer}>
      {details.length > 0 ? (
        <dl className="grid grid-cols-2 gap-2.5 text-sm">
          {details.map((detail) => (
            <div
              key={detail.label}
              className={cn("min-w-0 rounded-[10px] bg-sidebar p-2.5", detail.wide && "col-span-2")}
            >
              <dt className="text-xs text-muted-foreground">{detail.label}</dt>
              <dd className="mt-0.5 font-bold tabular-nums">{detail.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {children}
    </CatalogAside>
  );
}

/** The card's single footer action, as wide as the card. */
export function CatalogPanelAction(props: Omit<ComponentProps<typeof Button>, "variant" | "type">) {
  return (
    <Button
      {...props}
      type="button"
      variant="outline"
      className={cn("h-9 w-full rounded-[10px] font-semibold", props.className)}
    />
  );
}
