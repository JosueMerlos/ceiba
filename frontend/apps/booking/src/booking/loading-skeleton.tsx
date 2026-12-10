import { useTranslation } from "@ceiba/i18n";

/** The page's shape while the catalog arrives: never a blank screen on a slow network. */
export function LoadingSkeleton({ className }: { className: string }) {
  const { t } = useTranslation("booking");
  const pulse = "animate-pulse motion-reduce:animate-none";
  return (
    <div aria-busy="true" className={className}>
      <div className="h-[3px] overflow-hidden bg-muted">
        <div className={`h-[3px] w-[45%] bg-primary ${pulse}`} />
      </div>
      <p role="status" className="sr-only">
        {t("loading")}
      </p>
      <div className={`flex flex-col gap-3.5 border-b border-border p-4 ${pulse}`}>
        <div className="flex items-center gap-3">
          <span className="size-12 shrink-0 rounded-[14px] bg-muted" />
          <span className="flex flex-1 flex-col gap-2">
            <span className="h-4 w-[62%] rounded-md bg-muted" />
            <span className="h-[11px] w-[44%] rounded-md bg-muted/60" />
          </span>
        </div>
        <span className="h-14 rounded-xl bg-muted/60" />
      </div>
      <div className={`flex flex-col gap-3 px-4 py-5 ${pulse}`}>
        <span className="h-[11px] w-[30%] rounded-md bg-muted/60" />
        <span className="h-[22px] w-[70%] rounded-lg bg-muted" />
        <div className="flex gap-2">
          <span className="h-10 w-16 rounded-full bg-muted/60" />
          <span className="h-10 w-21 rounded-full bg-muted/60" />
          <span className="h-10 w-16 rounded-full bg-muted/60" />
          <span className="h-10 w-14 rounded-full bg-muted/60" />
        </div>
        {[0, 1, 2, 3, 4].map((index) => (
          <span key={index} className="h-16 rounded-xl bg-muted/60" />
        ))}
      </div>
    </div>
  );
}
