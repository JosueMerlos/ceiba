import { useTranslation } from "@ceiba/i18n";
import { Button, cn } from "@ceiba/ui";
import { ChevronLeft, Lock } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { RecordActions } from "../lib/catalog-record-actions";
import type { CatalogDetail } from "./catalog-record-detail";

/**
 * A catalog record over the whole phone screen: Back to the list, the record's avatar, name and one line, its facts as
 * tiles, the same sections as the computer's dialog, with the main action fixed at the bottom and the other in the top bar. Whoever only reads sees
 * why there is nothing to tap.
 */
export function CatalogDetailScreen({
  listTitle,
  title,
  subtitle,
  avatar,
  round,
  details,
  actions,
  onBack,
  children,
}: {
  listTitle: string;
  title: string;
  subtitle?: ReactNode;
  /** Absent: the name stands alone (a branch has no avatar). */
  avatar?: string;
  round?: boolean;
  details: readonly CatalogDetail[];
  /** Empty for whoever only reads. */
  actions: RecordActions;
  onBack(): void;
  children?: ReactNode;
}) {
  const { t } = useTranslation("appointments");
  const { primary, secondary } = actions;
  const readOnly = !primary && !secondary;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [title]);

  return createPortal(
    <div
      data-slot="catalog-detail-screen"
      className="fixed inset-0 z-40 flex flex-col bg-background text-[0.9375rem] text-foreground"
    >
      <header className="flex h-14 flex-none items-center gap-1 border-b border-muted pr-2 pl-1">
        <button
          type="button"
          aria-label={t("catalog.mobile.backToList")}
          onClick={onBack}
          className="grid size-11 place-items-center rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
        >
          <ChevronLeft className="size-[22px]" aria-hidden="true" />
        </button>
        <span className="flex-1 text-sm text-muted-foreground">{listTitle}</span>
        {secondary ? (
          <Button
            type="button"
            variant="ghost"
            disabled={secondary.disabled}
            onClick={secondary.onClick}
            className={cn(
              "h-11 px-2.5 font-bold",
              secondary.danger ? "text-destructive hover:text-destructive" : "text-primary",
            )}
          >
            {secondary.label}
          </Button>
        ) : null}
      </header>
      <div className="flex flex-1 flex-col gap-[18px] overflow-y-auto px-4 pt-4 pb-24">
        <div className="flex items-center gap-3">
          {avatar !== undefined ? (
            <span
              aria-hidden="true"
              className={cn(
                "grid size-14 shrink-0 place-items-center text-lg font-bold",
                "bg-accent text-accent-foreground",
                round ? "rounded-full" : "rounded-[14px]",
              )}
            >
              {avatar}
            </span>
          ) : null}
          <div className="min-w-0 flex-1">
            <h1
              ref={heading}
              tabIndex={-1}
              className="font-display text-2xl leading-tight font-semibold outline-none"
            >
              {title}
            </h1>
            {subtitle ? <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p> : null}
          </div>
        </div>
        {readOnly ? (
          <p className="flex items-center gap-2 rounded-[10px] bg-sidebar px-3 py-2.5 text-[0.8125rem] text-muted-foreground">
            <Lock className="size-4 shrink-0" aria-hidden="true" />
            {t("catalog.mobile.readOnlyNotice")}
          </p>
        ) : null}
        {details.length > 0 ? (
          <dl className="grid grid-cols-2 gap-2">
            {details.map((detail, index) => (
              <div
                key={detail.label}
                className={cn(
                  "min-w-0 rounded-[10px] bg-sidebar px-3 py-2.5",
                  (detail.wide || (details.length % 2 === 1 && index === details.length - 1)) &&
                    "col-span-2",
                )}
              >
                <dt className="text-xs text-muted-foreground">{detail.label}</dt>
                <dd className="mt-0.5 font-semibold tabular-nums">{detail.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {children}
      </div>
      {primary ? (
        <div className="absolute inset-x-0 bottom-0 border-t border-muted bg-background px-4 py-3">
          <Button
            type="button"
            disabled={primary.disabled}
            onClick={primary.onClick}
            className="h-[52px] w-full rounded-xl text-base font-bold"
          >
            {primary.label}
          </Button>
        </div>
      ) : null}
    </div>,
    document.body,
  );
}
