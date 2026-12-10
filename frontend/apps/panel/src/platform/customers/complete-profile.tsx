import { useTranslation } from "@ceiba/i18n";
import { Check } from "lucide-react";

const STEP_BOX = "flex w-full items-center gap-2.5 rounded-xl border bg-card p-3 text-left";

interface Props {
  hasConsent: boolean;
  hasEmail: boolean;
  onConsent(): void;
  onEmail(): void;
}

/**
 * What is still missing from a new customer's record. Name and phone are always there (the customer cannot exist
 * without them); the section goes away once the consent and the email are recorded too.
 */
export function CompleteProfile({ hasConsent, hasEmail, onConsent, onEmail }: Props) {
  const { t } = useTranslation("customers");
  if (hasConsent && hasEmail) return null;

  const steps = [
    { key: "nameAndPhone", done: true },
    { key: "consent", done: hasConsent, hint: t("profile.steps.consentHint"), onClick: onConsent },
    { key: "email", done: hasEmail, hint: t("profile.steps.emailHint"), onClick: onEmail },
  ] as const;

  return (
    <section aria-labelledby="complete-profile" className="flex flex-col gap-2">
      <h2 id="complete-profile" className="text-[0.8125rem] font-semibold text-muted-foreground">
        {t("profile.steps.title")}
      </h2>
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-2">
        {steps.map((step) => {
          const label = t(`profile.steps.${step.key}`);
          return (
            <li key={step.key} className="flex">
              {step.done ? (
                <div className={STEP_BOX}>
                  <span
                    aria-hidden="true"
                    className="grid size-5 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"
                  >
                    <Check className="size-[11px]" strokeWidth={3.5} />
                  </span>
                  <span className="font-semibold text-muted-foreground line-through">{label}</span>
                  <span className="sr-only">{t("profile.steps.done")}</span>
                </div>
              ) : (
                <button
                  type="button"
                  className={`${STEP_BOX} hover:bg-muted`}
                  onClick={step.onClick}
                >
                  <span
                    aria-hidden="true"
                    className="size-5 shrink-0 rounded-full border-[1.5px] border-muted-foreground/60"
                  />
                  <span className="flex flex-col">
                    <span className="font-semibold">{label}</span>
                    <span className="text-xs text-muted-foreground">{step.hint}</span>
                  </span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
