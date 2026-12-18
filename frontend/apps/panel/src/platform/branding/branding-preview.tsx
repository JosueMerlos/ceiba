import { applyBranding, type analyzeBranding } from "@ceiba/branding";
import { formatDuration, formatMinor, useTranslation } from "@ceiba/i18n";
import { Button, cn } from "@ceiba/ui";
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { BrandMark } from "./brand-mark";
import { sectionTitle } from "./section-title";

type Analysis = ReturnType<typeof analyzeBranding>;

interface BrandingPreviewProps {
  analysis: Analysis;
  name: string;
  tagline: string;
  logoUrl: string | null;
  className?: string;
}

/**
 * Live sample of the booking page's first screen, plus what was corrected so it stays readable. The sample is a
 * `[data-brand-scope]` container: the semantic tokens are declared again inside it, so the --brand-* written here (and
 * only here) restyle it while the rest of the panel keeps the saved brand.
 */
export function BrandingPreview({
  analysis,
  name,
  tagline,
  logoUrl,
  className,
}: BrandingPreviewProps) {
  const { t } = useTranslation("branding");
  const titleId = useId();
  const scope = useRef<HTMLDivElement>(null);
  const { vars, notices } = analysis;

  useLayoutEffect(() => {
    if (scope.current) applyBranding(scope.current, vars);
  }, [vars]);

  return (
    <section aria-labelledby={titleId} className={cn("grid gap-2.5", className)}>
      <h2 id={titleId} className={sectionTitle}>
        {t("preview.title")}
      </h2>
      {/* A sample, not controls: inert keeps its button out of the tab order and the accessibility tree. */}
      <div
        ref={scope}
        data-brand-scope
        inert
        className="overflow-hidden rounded-[1.25rem] border bg-background font-sans text-foreground shadow-lg"
      >
        <div className="flex items-center gap-3 bg-secondary px-4 py-3.5 text-secondary-foreground">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={t("preview.logoAlt", { name })}
              className="size-11 shrink-0 rounded-xl object-contain"
            />
          ) : (
            <BrandMark name={name} vars={vars} className="size-11 rounded-xl" />
          )}
          <div className="min-w-0">
            <p className="truncate text-[1.0625rem] leading-snug font-bold">{name}</p>
            <p className="truncate text-xs">{tagline || t("preview.fallbackTagline")}</p>
          </div>
        </div>

        <div className="grid gap-2.5 p-4">
          <p className="text-xl font-semibold">{t("preview.heading")}</p>
          <SampleService
            name={t("preview.chosenService")}
            minutes={40}
            priceMinor={25000}
            className="border-primary bg-secondary text-secondary-foreground ring-[0.5px] ring-primary"
          >
            <span className="grid size-7 place-items-center rounded-full bg-primary text-[0.8125rem] font-bold text-primary-foreground">
              1
            </span>
          </SampleService>
          <SampleService name={t("preview.otherService")} minutes={45} priceMinor={30000}>
            <span className="rounded-full bg-highlight px-2.5 py-0.5 text-xs font-bold text-highlight-foreground">
              {t("preview.badge")}
            </span>
          </SampleService>
          <p className="text-[0.8125rem] font-bold text-primary underline underline-offset-3">
            {t("preview.privacy")}
          </p>
          <Button className="h-12 w-full rounded-xl text-[0.9375rem] font-bold transition-none">
            {t("preview.cta")}
          </Button>
        </div>
      </div>
      <BrandingNotices notices={notices} />
    </section>
  );
}

interface SampleServiceProps {
  name: string;
  minutes: number;
  priceMinor: number;
  className?: string;
  children: ReactNode;
}

function SampleService({ name, minutes, priceMinor, className, children }: SampleServiceProps) {
  const { t } = useTranslation("branding");
  return (
    <div className={cn("flex items-center gap-2.5 rounded-xl border p-3", className)}>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{name}</p>
        <p className="text-xs">
          {t("preview.serviceMeta", {
            duration: formatDuration(minutes),
            price: formatMinor(priceMinor, "NIO"),
          })}
        </p>
      </div>
      {children}
    </div>
  );
}

function BrandingNotices({ notices }: { notices: Analysis["notices"] }) {
  const { t } = useTranslation("branding");
  const { darkText, unreadable, ringFallback } = notices;
  const whiteOnPrimary = !darkText.includes("primary") && !unreadable.includes("primary");
  return (
    <div role="status" className="grid gap-2">
      {whiteOnPrimary ? (
        <p className="rounded-lg bg-muted/50 px-3 py-2.5 text-[0.8125rem] text-muted-foreground">
          {t("notices.lightText")}
        </p>
      ) : null}
      {darkText.map((role) => (
        <Warning key={role}>{t("notices.darkText", { role: t(`notices.roles.${role}`) })}</Warning>
      ))}
      {unreadable.map((role) => (
        <Warning key={role}>
          {t("notices.unreadable", { role: t(`notices.roles.${role}`) })}
        </Warning>
      ))}
      {ringFallback ? <Warning>{t("notices.ringFallback")}</Warning> : null}
    </div>
  );
}

function Warning({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg bg-warning px-3 py-2.5 text-[0.8125rem] text-warning-foreground">
      {children}
    </p>
  );
}
