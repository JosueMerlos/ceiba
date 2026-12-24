import { useTranslation } from "@ceiba/i18n";
import type { ReactNode } from "react";
import { Brand } from "./brand";

/** Two columns that stack on narrow screens: who this is for on the dark side, the current step on the sheet. */
export function AuthFrame({ children }: { children: ReactNode }) {
  const { t } = useTranslation("backoffice");
  return (
    <div className="flex min-h-svh flex-wrap gap-2 bg-sidebar p-2">
      <section className="relative flex min-w-0 flex-[1_1_420px] flex-col gap-4 overflow-hidden rounded-2xl bg-foreground px-6 py-8 text-background md:px-12 md:py-10">
        {/* Growth rings, the screen's only decorative gesture. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-45 -bottom-50 size-150 rounded-full text-background/10"
          style={{
            backgroundImage:
              "repeating-radial-gradient(circle at center, transparent 0 39px, currentColor 39px 40px)",
          }}
        />
        <Brand className="relative" />
        <p className="relative mt-auto max-w-115 pt-8 font-display text-[2.5rem] leading-[1.1] font-semibold tracking-tight">
          {t("aside.title")}
        </p>
        <p className="relative max-w-105 leading-normal text-background/80">{t("aside.body")}</p>
      </section>
      <main className="grid min-w-0 flex-[1_1_420px] place-items-center rounded-2xl border bg-background px-6 py-10">
        {children}
      </main>
    </div>
  );
}

interface StepHeaderProps {
  title: string;
  description: string;
}

export function StepHeader({ title, description }: StepHeaderProps) {
  return (
    <div className="grid gap-1.5">
      <h1 className="font-display text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="leading-normal text-muted-foreground">{description}</p>
    </div>
  );
}

export function FormError({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-sm font-medium text-destructive"
    >
      {children}
    </p>
  );
}
