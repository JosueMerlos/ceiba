import {
  describeError,
  isApiError,
  useCreateOrganizationMutation,
  type PlatformOrganization,
} from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button, cn, PageHeader } from "@ceiba/ui";
import { Check } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { longDate } from "../format";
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
import { Choice, Field } from "./field";
import { SlugField, useSlugCheck } from "./slug-field";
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
  const companyNameProps = typed("companyName");
  const branchNameProps = typed("branchName");
  const addressProps = typed("address");
  const phoneProps = typed("phone");
  const ownerNameProps = typed("ownerName");
  const ownerEmailProps = typed("ownerEmail");
  const review = [
    ["organization", draft.name],
    ["company", `${draft.companyName}, ceiba.app/c/${draft.slug}`],
    ["branch", `${draft.branchName}, ${draft.time_zone}`],
    ["owner", `${draft.ownerName}, ${draft.ownerEmail}`],
  ] as const;

  const goTo = (target: Step) => {
    setStep(target);
    setReached((current) => Math.max(current, STEPS.indexOf(target)));
  };

  const missing = (target: Step): Errors =>
    Object.fromEntries(
      REQUIRED[target]
        .filter((name) => !draft[name].trim())
        .map((name) => [name, t("backoffice:signUp.required")]),
    );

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
        const invalid = isApiError(error)
          ? error.errors.find((item) => FIELD_OF[item.field])
          : undefined;
        if (invalid) {
          const target = FIELD_OF[invalid.field]!;
          setErrors({ [target.field]: invalid.message });
          return goTo(target.step);
        }
        setFailure(describeError(error, t));
      },
    });
  };

  const submit = () => {
    // The step pills go back and forth without validating, so the review checks every step again.
    for (const target of step === "review" ? STEPS : [step]) {
      const empty = missing(target);
      if (Object.keys(empty).length) {
        setErrors(empty);
        return goTo(target);
      }
    }
    if (step === "review") return send();
    // Without an answer the operator goes on: the creation itself rejects a taken slug.
    if (step === "company" && (errors.slug || (!slugCheck.answer?.available && !slugCheck.failed)))
      return;
    goTo(STEPS[STEPS.indexOf(step) + 1]!);
  };

  if (created) {
    return (
      <div className="grid max-w-prose gap-4">
        <h1 className="font-display text-2xl font-semibold md:text-3xl">
          {t("backoffice:signUp.created", { name: created.name })}
        </h1>
        {created.owner_invitation ? (
          <p>
            {t("backoffice:signUp.invitationSent", {
              email: created.owner_invitation.email,
              date: longDate(created.owner_invitation.expires_at),
            })}
          </p>
        ) : null}
        <div className="grid gap-1">
          <h2 className="font-semibold">{t("backoffice:signUp.nextSteps")}</h2>
          <p className="text-muted-foreground">{t("backoffice:signUp.nextStepsBody")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link to={`/organizaciones/${created.id}`}>{t("backoffice:signUp.view")}</Link>
          </Button>
          <Button variant="outline" onClick={onAnother}>
            {t("backoffice:signUp.another")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <Link to="/organizaciones" className="text-sm text-muted-foreground hover:underline">
        {t("backoffice:signUp.back")}
      </Link>
      <PageHeader title={t("backoffice:signUp.title")} description={t("backoffice:signUp.intro")} />
      <nav aria-label={t("backoffice:signUp.steps")} className="mb-6">
        <ol className="flex flex-wrap gap-2">
          {STEPS.map((name, index) => {
            const done = index < STEPS.indexOf(step);
            return (
              <li key={name}>
                <button
                  type="button"
                  aria-current={name === step ? "step" : undefined}
                  disabled={index > reached}
                  onClick={() => goTo(name)}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold disabled:opacity-50",
                    name === step
                      ? "border-foreground bg-foreground text-background"
                      : "bg-card text-muted-foreground",
                  )}
                >
                  {done ? <Check aria-hidden="true" className="size-3.5" /> : null}
                  {t(`backoffice:signUp.stepNames.${name}`)}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,32rem)_minmax(0,18rem)]">
        <form
          noValidate
          className="grid content-start gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <h2 className="font-display text-xl font-semibold">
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
                {...legalNameProps}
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
            </>
          ) : null}

          {step === "branch" ? (
            <>
              <Field label={t("backoffice:signUp.branchName")} {...branchNameProps} />
              <Field label={t("backoffice:signUp.address")} {...addressProps} />
              <Field
                label={t("backoffice:signUp.phone")}
                prefix="+505"
                type="tel"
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
              <p className="text-sm text-muted-foreground">{t("backoffice:signUp.branchNote")}</p>
            </>
          ) : null}

          {step === "owner" ? (
            <>
              <Field label={t("backoffice:signUp.ownerName")} {...ownerNameProps} />
              <Field
                label={t("backoffice:signUp.ownerEmail")}
                help={t("backoffice:signUp.ownerEmailHelp")}
                type="email"
                {...ownerEmailProps}
              />
            </>
          ) : null}

          {step === "review" ? (
            <>
              <dl className="divide-y rounded-xl border">
                {review.map(([section, value]) => (
                  <div key={section} className="flex items-center justify-between gap-3 p-4">
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        {t(`backoffice:signUp.stepNames.${section}`)}
                      </dt>
                      <dd className="font-semibold">{value}</dd>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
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

          <div className="flex flex-wrap gap-2">
            {step === "organization" ? null : (
              <Button
                type="button"
                variant="outline"
                onClick={() => goTo(STEPS[STEPS.indexOf(step) - 1]!)}
              >
                {t("backoffice:signUp.previous")}
              </Button>
            )}
            <Button type="submit" loading={create.isPending}>
              {t(step === "review" ? "backoffice:signUp.create" : "backoffice:signUp.next")}
            </Button>
          </div>
        </form>
        <Summary draft={draft} reached={reached} />
      </div>
    </>
  );
}
