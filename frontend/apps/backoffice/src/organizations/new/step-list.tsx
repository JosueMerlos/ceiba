import { useTranslation } from "@ceiba/i18n";
import { cn } from "@ceiba/ui";
import { Check } from "lucide-react";
import { STEPS, type Step } from "./draft";

/** A column of numbered steps; on narrow screens one line, so the list never pushes the form down. */
export function StepList({
  step,
  reached,
  onSelect,
}: {
  step: Step;
  reached: number;
  onSelect(step: Step): void;
}) {
  const { t } = useTranslation("backoffice");
  const at = STEPS.indexOf(step);
  return (
    <nav aria-label={t("signUp.steps")}>
      <p className="text-sm font-semibold text-muted-foreground lg:hidden">
        {t("signUp.stepProgress", {
          current: at + 1,
          total: STEPS.length,
          name: t(`signUp.stepNames.${step}`),
        })}
      </p>
      <ol className="hidden content-start gap-1 lg:grid">
        {STEPS.map((name, index) => {
          const current = name === step;
          const done = index < at;
          return (
            <li key={name}>
              <button
                type="button"
                aria-current={current ? "step" : undefined}
                disabled={index > reached}
                onClick={() => onSelect(name)}
                className={cn(
                  "flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm font-semibold disabled:cursor-default",
                  current
                    ? "bg-accent font-bold text-accent-foreground"
                    : done
                      ? "text-foreground"
                      : "text-muted-foreground",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold",
                    current
                      ? "bg-primary text-primary-foreground"
                      : done
                        ? "bg-foreground text-background"
                        : "border bg-card",
                  )}
                >
                  {done ? <Check className="size-3.5" /> : index + 1}
                </span>
                {t(`signUp.stepNames.${name}`)}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
