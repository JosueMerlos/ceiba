import { useTranslation } from "@ceiba/i18n";
import { cn } from "@ceiba/ui";
import { ChevronLeft, Lock } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { CatalogDetail } from "./catalog-detail-panel";

/**
 * A catalog record over the whole phone screen: Back to the list, the record's avatar, name and one line, its facts as
 * tiles, the same sections as the computer's card, and its actions fixed at the bottom. Whoever only reads sees
 * why there is nothing to tap.
 */
export function CatalogDetailScreen({
  listTitle,
  title,
  subtitle,
  avatar,
  round,
  details,
  action,
  readOnly,
  onBack,
  headerAction,
  children,
}: {
  listTitle: string;
  title: string;
  subtitle?: ReactNode;
  /** Absent: the name stands alone (a branch has no avatar). */
  avatar?: string;
  round?: boolean;
  /** A secondary action in the top bar, next to Back (a branch's «Editar datos»). */
  headerAction?: ReactNode;
  details: readonly CatalogDetail[];
  /** The fixed bottom buttons (edit and archive, or restore); absent for whoever only reads. */
  action?: ReactNode;
  readOnly: boolean;
  onBack(): void;
  children?: ReactNode;
}) {
  const { t } = useTranslation("appointments");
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
        {headerAction}
      </header>
      <div className="flex flex-1 flex-col gap-[18px] overflow-y-auto px-4 pt-4 pb-24">
        <div className="flex items-center gap-3">
          {avatar !== undefined ? (
            <span
              aria-hidden="true"
              className={cn(
                "grid size-14 shrink-0 place-items-center text-lg font-bold",
                round
                  ? "rounded-full bg-primary text-primary-foreground"
                  : "rounded-[14px] bg-accent text-accent-foreground",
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
      {action ? (
        <div className="absolute inset-x-0 bottom-0 flex gap-2 border-t border-muted bg-background px-4 py-3 [&>button]:h-[52px] [&>button]:w-full [&>button]:rounded-xl [&>button]:text-base [&>button]:font-bold">
          {action}
        </div>
      ) : null}
    </div>,
    document.body,
  );
}
