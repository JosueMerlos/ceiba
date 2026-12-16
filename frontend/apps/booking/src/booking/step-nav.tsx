import { useTranslation } from "@ceiba/i18n";
import type { BookingFlow, Step } from "../flow/use-booking-flow";
import { CheckIcon } from "./icons";

const STEPS = [
  { step: 1, key: "steps.services" },
  { step: 2, key: "steps.schedule" },
  { step: 3, key: "steps.details" },
] as const satisfies readonly { step: Step; key: string }[];

/** The three steps by name: the current one marked, the ones done a way back, the ones ahead not yet reachable. */
export function StepNav({ flow }: { flow: BookingFlow }) {
  const { t } = useTranslation("booking");
  const current = flow.state.step;
  const sending = flow.state.submission.status === "submitting";

  return (
    <nav aria-label={t("steps.nav")}>
      <ol className="m-0 flex list-none flex-wrap items-center gap-3 p-0">
        {STEPS.map(({ step, key }, index) => {
          const isCurrent = step === current;
          const done = step < current;
          const ahead = step > current;
          const locked = ahead || (done && sending);
          return (
            <li key={step} className="flex items-center gap-3">
              <button
                type="button"
                aria-current={isCurrent ? "step" : undefined}
                aria-disabled={locked || undefined}
                onClick={() => flow.backTo(step)}
                className={`flex h-11 items-center gap-2.5 rounded-lg px-1.5 text-[15px] ${
                  isCurrent ? "font-bold" : "font-semibold"
                } ${ahead ? "text-muted-foreground" : "text-foreground"} ${locked ? "cursor-not-allowed" : ""}`}
              >
                <span
                  aria-hidden="true"
                  className={`grid size-7 place-items-center rounded-full text-[13px] font-bold ${
                    ahead
                      ? "border-[1.5px] border-input text-muted-foreground"
                      : "bg-primary text-primary-foreground"
                  }`}
                >
                  {done ? <CheckIcon /> : step}
                </span>
                {t(key)}
                {done && <span className="sr-only">{t("steps.done")}</span>}
              </button>
              {index < STEPS.length - 1 && (
                <span
                  aria-hidden="true"
                  className={`h-0.5 w-12 rounded-full ${done ? "bg-primary" : "bg-border"}`}
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
