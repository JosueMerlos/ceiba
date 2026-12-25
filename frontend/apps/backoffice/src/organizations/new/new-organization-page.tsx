import {
  describeError,
  isApiError,
  useCreateOrganizationMutation,
  type PlatformOrganization,
} from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button, PageHeader } from "@ceiba/ui";
import { Mail } from "lucide-react";
import { useRef, useState } from "react";
import { BackLink } from "../back-link";
import { parsePercent } from "../baseline";
import {
  BUSINESS_TYPES,
  CURRENCIES,
  EMPTY_DRAFT,
  FIELD_OF,
  REQUIRED,
  STEPS,
  TIME_ZONES,
  toBody,
  type Draft,
  type Errors,
  type Step,
} from "./draft";
import { Choice, Field } from "../field";
import { SignUpDone } from "./sign-up-done";
import { SlugField, useSlugCheck } from "./slug-field";
import { StepList } from "./step-list";
import { Summary } from "./summary";

export function NewOrganizationPage() {
  // A new key is a new, empty form.
  const [round, setRound] = useState(0);
  return <SignUp key={round} onAnother={() => setRound(round + 1)} />;
}

function SignUp({ onAnother }: { onAnother(): void }) {
  const { t } = useTranslation(["backoffice", "errors"]);
  const create = useCreateOrganizationMutation();
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [step, setStep] = useState<Step>("organization");
  const [reached, setReached] = useState(0);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [created, setCreated] = useState<PlatformOrganization | null>(null);
  const sending = useRef(false);
  const slugCheck = useSlugCheck(draft.slug);

  const set = (name: keyof Draft) => (value: string) => {
    setDraft((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  };
  const typed = (name: keyof Draft) => ({
    value: draft[name],
    error: errors[name],
    onChange: (event: { target: { value: string } }) => set(name)(event.target.value),
  });

  const nameProps = typed("name");
  const legalNameProps = typed("legal_name");
  const baselineProps = typed("baseline");
  const companyNameProps = typed("companyName");
  const branchNameProps = typed("branchName");
  const addressProps = typed("address");
  const phoneProps = typed("phone");
  const ownerNameProps = typed("ownerName");
  const ownerEmailProps = typed("ownerEmail");
  const lower = (text: string) => text.toLocaleLowerCase("es-NI");
  const companyDetail = [
    `ceiba.app/c/${draft.slug}`,
    lower(t(`backoffice:signUp.businessTypes.${draft.business_type as "dental"}`)),
    t(`backoffice:organization.currency.${draft.currency as "NIO"}`),
  ].join(", ");
  const phone = toBody(draft).branch.phone_e164;
  const baseline = parsePercent(draft.baseline);
  const organizationDetail = [
    draft.legal_name.trim().replace(/\.$/, ""),
    baseline === null ? "" : t("backoffice:signUp.baselineReview", { value: baseline }),
  ]
    .filter(Boolean)
    .join(". ");
  const review = [
    ["organization", draft.name, organizationDetail],
    ["company", draft.companyName, companyDetail],
    ["branch", draft.branchName, [draft.time_zone, phone].filter(Boolean).join(", ")],
    ["owner", draft.ownerName, draft.ownerEmail],
  ] as const;

  const goTo = (target: Step) => {
    setStep(target);
    setReached((current) => Math.max(current, STEPS.indexOf(target)));
  };

  const invalid = (target: Step): Errors => {
    const found: Errors = Object.fromEntries(
      REQUIRED[target]
        .filter((name) => !draft[name].trim())
        .map((name) => [name, t("backoffice:signUp.required")]),
    );
    if (target === "organization" && draft.baseline.trim() && baseline === null)
      found.baseline = t("backoffice:signUp.baselineInvalid");
    return found;
  };

  const send = () => {
    // The mutation's state lags behind a double click.
    if (sending.current) return;
    sending.current = true;
    setFailure(null);
    create.mutate(toBody(draft), {
      onSuccess: (answer) => setCreated(answer.data),
      onSettled: () => {
        sending.current = false;
      },
      onError: (error) => {
        // Someone took the slug between the check and the creation.
        if (isApiError(error) && error.status === 409) {
          setErrors({ slug: t("backoffice:signUp.slugTaken") });
          return goTo("company");
        }
        const rejected = isApiError(error)
          ? error.errors.find((item) => FIELD_OF[item.field])
          : undefined;
        if (rejected) {
          const target = FIELD_OF[rejected.field]!;
          setErrors({ [target.field]: rejected.message });
          return goTo(target.step);
        }
        setFailure(describeError(error, t));
      },
    });
  };

  const submit = () => {
    // The step pills go back and forth without validating, so the review checks every step again.
    for (const target of step === "review" ? STEPS : [step]) {
      const found = invalid(target);
      if (Object.keys(found).length) {
        setErrors(found);
        return goTo(target);
      }
    }
    if (step === "review") return send();
    // Without an answer the operator goes on: the creation itself rejects a taken slug.
    if (step === "company" && (errors.slug || (!slugCheck.answer?.available && !slugCheck.failed)))
      return;
    goTo(STEPS[STEPS.indexOf(step) + 1]!);
  };

  if (created) return <SignUpDone created={created} onAnother={onAnother} />;

  return (
    <>
      <BackLink to="/organizaciones" label={t("backoffice:organization.back")} />
      <PageHeader title={t("backoffice:signUp.title")} description={t("backoffice:signUp.intro")} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[12.5rem_minmax(0,1fr)] lg:items-start lg:gap-8 xl:grid-cols-[12.5rem_minmax(0,35rem)_minmax(15rem,18.75rem)]">
        <StepList step={step} reached={reached} onSelect={goTo} />
        <form
          noValidate
          aria-labelledby="sign-up-step"
          className="grid grid-cols-[minmax(0,1fr)] content-start gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <h2 id="sign-up-step" className="font-display text-xl font-semibold">
            {t(`backoffice:signUp.headings.${step}`)}
          </h2>

          {step === "organization" ? (
            <>
              <Field
                label={t("backoffice:signUp.organizationName")}
                help={t("backoffice:signUp.organizationNameHelp")}
                {...nameProps}
              />
              <Field
                label={t("backoffice:signUp.legalName")}
                help={t("backoffice:signUp.legalNameHelp")}
                optional
                {...legalNameProps}
              />
              <Field
                label={t("backoffice:signUp.baseline")}
                help={t("backoffice:signUp.baselineHelp")}
                optional
                inputMode="numeric"
                suffix="%"
                className="w-32"
                {...baselineProps}
              />
            </>
          ) : null}

          {step === "company" ? (
            <>
              <Field label={t("backoffice:signUp.companyName")} {...companyNameProps} />
              <SlugField
                value={draft.slug}
                onChange={set("slug")}
                error={errors.slug}
                check={slugCheck}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <Choice
                  label={t("backoffice:signUp.businessType")}
                  value={draft.business_type}
                  onChange={set("business_type")}
                  error={errors.business_type}
                  options={BUSINESS_TYPES.map((value) => ({
                    value,
                    label: t(`backoffice:signUp.businessTypes.${value}`),
                  }))}
                />
                <Choice
                  label={t("backoffice:signUp.currency")}
                  value={draft.currency}
                  onChange={set("currency")}
                  error={errors.currency}
                  options={CURRENCIES.map((value) => ({
                    value,
                    label: t(`backoffice:signUp.currencies.${value}`),
                  }))}
                />
              </div>
            </>
          ) : null}

          {step === "branch" ? (
            <>
              <Field label={t("backoffice:signUp.branchName")} {...branchNameProps} />
              <Field label={t("backoffice:signUp.address")} optional {...addressProps} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label={t("backoffice:signUp.phone")}
                  prefix="+505"
                  type="tel"
                  optional
                  {...phoneProps}
                />
                <Choice
                  label={t("backoffice:signUp.timeZone")}
                  help={t("backoffice:signUp.timeZoneHelp")}
                  value={draft.time_zone}
                  onChange={set("time_zone")}
                  error={errors.time_zone}
                  options={TIME_ZONES.map((value) => ({ value, label: value }))}
                />
              </div>
              <p className="rounded-lg bg-muted px-3 py-2.5 text-sm text-muted-foreground">
                {t("backoffice:signUp.branchNote")}
              </p>
            </>
          ) : null}

          {step === "owner" ? (
            <>
              <Field label={t("backoffice:signUp.ownerName")} {...ownerNameProps} />
              <Field label={t("backoffice:signUp.ownerEmail")} type="email" {...ownerEmailProps} />
              <p className="flex items-start gap-2.5 rounded-xl bg-accent p-3.5 text-sm leading-relaxed text-accent-foreground">
                <Mail aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                {t("backoffice:signUp.ownerNote")}
              </p>
            </>
          ) : null}

          {step === "review" ? (
            <>
              <dl className="divide-y rounded-xl border">
                {review.map(([section, value, detail]) => (
                  <div key={section} className="flex items-start gap-4 px-4 py-3.5 text-sm">
                    <dt className="w-28 shrink-0 font-semibold text-muted-foreground">
                      {t(`backoffice:signUp.stepNames.${section}`)}
                    </dt>
                    <dd className="grid min-w-0 flex-1 gap-0.5 break-words">
                      <span className="font-semibold">{value}</span>
                      <span className="text-muted-foreground">{detail}</span>
                    </dd>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="font-bold text-primary"
                      aria-label={t("backoffice:signUp.changeSection", {
                        section: t(`backoffice:signUp.stepNames.${section}`),
                      })}
                      onClick={() => goTo(section)}
                    >
                      {t("backoffice:signUp.change")}
                    </Button>
                  </div>
                ))}
              </dl>
              <p className="text-sm text-muted-foreground">{t("backoffice:signUp.atomic")}</p>
            </>
          ) : null}

          {failure ? (
            <p role="alert" className="text-sm text-destructive">
              {failure}
            </p>
          ) : null}

          <div className="flex gap-2.5 border-t pt-3">
            {step === "organization" ? null : (
              <Button
                type="button"
                variant="outline"
                onClick={() => goTo(STEPS[STEPS.indexOf(step) - 1]!)}
              >
                {t("backoffice:signUp.previous")}
              </Button>
            )}
            <Button
              type="submit"
              // The longest label has to wrap rather than push the page wider than a phone.
              className="ml-auto h-auto min-h-(--button-height) min-w-0 shrink py-1.5 whitespace-normal"
              loading={create.isPending}
            >
              {t(step === "review" ? "backoffice:signUp.create" : "backoffice:signUp.next")}
            </Button>
          </div>
        </form>
        <Summary draft={draft} reached={reached} />
      </div>
    </>
  );
}
