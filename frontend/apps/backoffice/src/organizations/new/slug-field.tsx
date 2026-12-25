import { useSlugAvailabilityQuery } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button } from "@ceiba/ui";
import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { Field } from "../field";

const DELAY = 300;

/** The server's answer about exactly the slug as typed, or why there is none yet. */
export function useSlugCheck(slug: string) {
  const [settled, setSettled] = useState(slug);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(slug), DELAY);
    return () => clearTimeout(timer);
  }, [slug]);
  const query = useSlugAvailabilityQuery(settled);
  const current = settled === slug;
  const answer = current && slug ? (query.data?.data ?? null) : null;
  const failed = current && query.isError;
  return { answer, failed, checking: !!slug && !answer && !failed };
}

export function SlugField({
  value,
  onChange,
  error,
  check,
}: {
  value: string;
  onChange(value: string): void;
  error?: string;
  check: ReturnType<typeof useSlugCheck>;
}) {
  const { t } = useTranslation("backoffice");
  const { answer } = check;
  const problem =
    answer && !answer.available
      ? t(
          answer.reason === "taken"
            ? "signUp.slugTaken"
            : answer.reason === "reserved"
              ? "signUp.slugReserved"
              : "signUp.slugInvalid",
        )
      : undefined;

  return (
    <Field
      label={t("signUp.slug")}
      inset="ceiba.app/c/"
      help={t("signUp.slugHelp")}
      value={value}
      autoCapitalize="none"
      spellCheck={false}
      maxLength={40}
      error={problem ?? error}
      onChange={(event) => onChange(event.target.value.toLowerCase().replace(/\s+/g, "-"))}
    >
      {check.checking ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("signUp.slugChecking")}
        </p>
      ) : null}
      {!error && check.failed ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("signUp.slugUnchecked")}
        </p>
      ) : null}
      {!error && answer?.available ? (
        <p role="status" className="flex items-center gap-1.5 text-sm font-semibold text-primary">
          <Check aria-hidden="true" className="size-3.5" />
          {t("signUp.slugAvailable")}
        </p>
      ) : null}
      {answer?.suggestions.length ? (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          {t("signUp.free")}
          {answer.suggestions.map((suggestion) => (
            <Button
              key={suggestion}
              type="button"
              variant="outline"
              size="sm"
              className="rounded-full font-semibold"
              onClick={() => onChange(suggestion)}
            >
              {suggestion}
            </Button>
          ))}
        </p>
      ) : null}
    </Field>
  );
}
