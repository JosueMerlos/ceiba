import { useTranslation } from "@ceiba/i18n";
import { Button, Dialog, DialogClose, DialogContent, DialogTitle, cn, initials } from "@ceiba/ui";
import { X } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { useCompactScreen } from "../../../platform/ui/use-compact-screen";
import type { RecordActions } from "../lib/catalog-record-actions";
import { CatalogDetailScreen } from "./catalog-detail-screen";

export interface CatalogDetail {
  label: string;
  value: ReactNode;
  /** Takes the whole width: for values that are a list of names rather than a figure. */
  wide?: boolean;
}

interface CatalogRecordDetailProps {
  title: string;
  /** One line under the name: a service's category, a professional's status, a resource's kind. */
  subtitle?: ReactNode;
  onClose(): void;
  /** Where focus goes when the record closes back to the list. */
  onReturnFocus?(): void;
  /** The entity's facts, read only, as tiles. Facts that say nothing (a zero, the usual status) are left out. */
  details: readonly CatalogDetail[];
  /** What the role may do from here; empty for whoever only reads. */
  actions: RecordActions;
  /** Sections below the facts: who provides it, hours, absences, the branch's own values. */
  children?: ReactNode;
  /** The page title, shown next to the phone's Back. */
  listTitle: string;
  /** A round avatar (people) instead of a square one (things). */
  round?: boolean;
  /** A record without an avatar: the name stands alone. */
  noAvatar?: boolean;
}

/**
 * Read view of one catalog row: a centered dialog on a computer, the whole screen on a phone. Editing never happens
 * here: it opens the entity's form, which takes this view's place.
 */
export function CatalogRecordDetail({
  title,
  subtitle,
  onClose,
  onReturnFocus,
  details,
  actions,
  children,
  listTitle,
  round,
  noAvatar = false,
}: CatalogRecordDetailProps) {
  const { t } = useTranslation("common");
  const compact = useCompactScreen();
  const heading = useRef<HTMLHeadingElement>(null);
  const { primary, secondary } = actions;
  const avatar = noAvatar ? undefined : initials(title);

  if (compact) {
    return (
      <CatalogDetailScreen
        listTitle={listTitle}
        title={title}
        subtitle={subtitle}
        avatar={avatar}
        round={round}
        details={details}
        actions={actions}
        onBack={onClose}
      >
        {children}
      </CatalogDetailScreen>
    );
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        data-slot="catalog-record"
        closeLabel={false}
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          heading.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // This view also goes away to make room for the form, whose focus must stay where it is.
          if (!document.querySelector("[role=dialog], [role=alertdialog]")) onReturnFocus?.();
        }}
        className="flex flex-col gap-0 overflow-hidden rounded-[18px] p-0 sm:max-w-[660px]"
      >
        <div className="flex items-center gap-3 px-6 pt-5 pb-1">
          {avatar !== undefined ? (
            <span
              aria-hidden="true"
              className={cn(
                "grid size-11 shrink-0 place-items-center bg-accent text-sm font-bold text-accent-foreground",
                round ? "rounded-full" : "rounded-xl",
              )}
            >
              {avatar}
            </span>
          ) : null}
          <div className="min-w-0 flex-1">
            <DialogTitle
              ref={heading}
              tabIndex={-1}
              className="text-[1.3125rem] leading-snug outline-none"
            >
              {title}
            </DialogTitle>
            {subtitle ? (
              <p
                data-slot="catalog-record-subtitle"
                className="mt-0.5 text-[0.8125rem] text-muted-foreground"
              >
                {subtitle}
              </p>
            ) : null}
          </div>
          <DialogClose asChild>
            <button
              type="button"
              aria-label={t("close")}
              className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-sidebar focus-visible:outline-2 focus-visible:outline-ring"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </DialogClose>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 pt-4 pb-[22px] text-sm">
          {details.length > 0 ? (
            <dl className="grid grid-cols-2 gap-2.5">
              {details.map((detail) => (
                <div
                  key={detail.label}
                  className={cn(
                    "min-w-0 rounded-[10px] bg-sidebar px-3 py-2.5",
                    detail.wide && "col-span-2",
                  )}
                >
                  <dt className="text-xs text-muted-foreground">{detail.label}</dt>
                  <dd className="mt-0.5 font-bold tabular-nums">{detail.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {children}
        </div>
        {primary || secondary ? (
          <div
            data-slot="catalog-record-footer"
            className="flex flex-wrap items-center justify-end gap-2.5 border-t border-muted px-6 py-3.5"
          >
            {secondary ? (
              <Button
                type="button"
                variant="ghost"
                disabled={secondary.disabled}
                onClick={secondary.onClick}
                className={cn(
                  "mr-auto -ml-3 h-11 rounded-[10px] px-3 font-bold",
                  secondary.danger && "text-destructive hover:text-destructive",
                )}
              >
                {secondary.label}
              </Button>
            ) : null}
            {primary ? (
              <Button
                type="button"
                disabled={primary.disabled}
                onClick={primary.onClick}
                className="h-11 rounded-[10px] px-5 font-bold"
              >
                {primary.label}
              </Button>
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
