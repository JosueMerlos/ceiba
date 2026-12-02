import { useTranslation } from "@ceiba/i18n";
import { cn } from "@ceiba/ui";
import { Check } from "lucide-react";
import type { ReactNode } from "react";

/** A section's title, whose number turns into a check once the section is complete. */
export function SectionHeading({
  id,
  number,
  done,
  children,
}: {
  id: string;
  number: number;
  done: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation("appointments");
  return (
    <div className="mr-auto flex items-center gap-2">
      <span
        aria-hidden="true"
        className={cn(
          "grid size-[22px] flex-none place-items-center rounded-full text-[0.6875rem] font-bold",
          done ? "bg-primary text-primary-foreground" : "bg-sidebar text-muted-foreground",
        )}
      >
        {done ? <Check className="size-3" strokeWidth={3} /> : number}
      </span>
      <h3 id={id} className="font-sans text-[0.9375rem] font-bold tracking-normal">
        {children}
      </h3>
      {done ? <span className="sr-only">{t("agenda.booking.done")}</span> : null}
    </div>
  );
}
