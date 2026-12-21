import { Button, cn } from "@ceiba/ui";
import type { ComponentProps, ReactNode } from "react";
import { initials } from "../../../platform/shell/initials";
import { useCompactScreen } from "../../../platform/ui/use-compact-screen";
import { CatalogAside } from "./catalog-aside";
import { CatalogDetailScreen } from "./catalog-detail-screen";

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
  /** The page title, shown next to the phone's Back. */
  listTitle: string;
  /** A round avatar (people) instead of a square one (things). */
  round?: boolean;
  /** Without an avatar on the phone: the name stands alone. */
  noAvatar?: boolean;
  /** The phone's top-bar action, next to Back; the computer's card has only its footer. */
  headerAction?: ReactNode;
}

/**
 * Read view of one catalog row: a floating card on a computer, the whole screen on a phone. Editing never happens here:
 * it opens the entity's form. Without a footer action the phone says it is read only.
 */
export function CatalogDetailPanel({
  id,
  title,
  subtitle,
  onClose,
  details,
  footer,
  children,
  listTitle,
  round,
  noAvatar = false,
  headerAction,
}: CatalogDetailPanelProps) {
  const compact = useCompactScreen();
  if (compact) {
    return (
      <CatalogDetailScreen
        listTitle={listTitle}
        title={title}
        subtitle={subtitle}
        avatar={noAvatar ? undefined : initials(title)}
        round={round}
        headerAction={headerAction}
        details={details}
        action={footer}
        readOnly={footer === undefined && headerAction === undefined}
        onBack={onClose}
      >
        {children}
      </CatalogDetailScreen>
    );
  }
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

/**
 * The detail's action: as wide as the card, or the phone's main button fixed at the bottom. A `secondary` one (archive,
 * next to edit) never takes the phone's primary color.
 */
export function CatalogPanelAction({
  secondary = false,
  ...props
}: Omit<ComponentProps<typeof Button>, "variant" | "type"> & { secondary?: boolean }) {
  const compact = useCompactScreen();
  return (
    <Button
      {...props}
      type="button"
      variant={compact && !secondary ? "default" : "outline"}
      className={cn(!compact && "h-9 w-full rounded-[10px] font-semibold", props.className)}
    />
  );
}
