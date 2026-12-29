import { currencySymbol, formatMinor, useTranslation } from "@ceiba/i18n";
import {
  Button,
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  Input,
} from "@ceiba/ui";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import type { Service, ServiceOverride, ServiceOverrideInput } from "../api/catalog";
import { minorToInput, parsePriceToMinor } from "../lib/money";
import { reportSubmitError } from "../../../platform/forms/report-submit-error";
import { FormAlert } from "./form-alert";

interface BranchOverrideFieldsProps {
  service: Service;
  override?: ServiceOverride | null;
  branchName: string;
  /** Per-field gates: a branch manager may change the duration without being allowed to touch the price. */
  canEditDuration: boolean;
  canEditPrice: boolean;
  /** Receives ONLY the keys the user changed (the PUT is a merge); null removes that value. */
  onSubmit(change: ServiceOverrideInput): Promise<unknown>;
  onReset?(): Promise<unknown>;
  /** Whether a value was typed and not saved, so that leaving the record asks first. */
  onDirtyChange?(dirty: boolean): void;
}

interface Values {
  duration: string;
  price: string;
}

const WHOLE = /^\d+$/;

/** Duration and price of one service in one branch. A field the role cannot edit is shown as plain text, not as a disabled input. */
export function BranchOverrideFields({
  service,
  override,
  branchName,
  canEditDuration,
  canEditPrice,
  onSubmit,
  onReset,
  onDirtyChange,
}: BranchOverrideFieldsProps) {
  const { t } = useTranslation(["appointments", "errors"]);
  const [unchanged, setUnchanged] = useState(false);
  const initialDuration = override?.duration_minutes ?? null;
  const initialPrice = override?.price_minor ?? null;
  const effectiveDuration = initialDuration ?? service.duration_minutes;
  const effectivePrice = initialPrice ?? service.price_minor;
  // The fields start with what is charged here, own or inherited.
  const loaded: Values = {
    duration: String(effectiveDuration),
    price: minorToInput(effectivePrice),
  };
  const form = useForm<Values>({ defaultValues: loaded });
  const dirty = form.formState.isDirty;
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  const durationValid = (value: string) =>
    value.trim() === "" || (WHOLE.test(value.trim()) && Number(value) > 0)
      ? true
      : t("catalog.override.errors.durationInvalid");
  const priceValid = (value: string) =>
    value.trim() === "" || parsePriceToMinor(value) !== null
      ? true
      : t("catalog.override.errors.priceInvalid");

  const submit = form.handleSubmit(async (values) => {
    // Only what was typed is sent: an inherited value must not become the branch's own by saving the other one.
    // Against what the fields opened with: a refetch may have changed the service's own values since.
    const opened = form.formState.defaultValues;
    const change: ServiceOverrideInput = {};
    if (canEditDuration && values.duration !== opened?.duration) {
      const next = values.duration.trim() === "" ? null : Number(values.duration);
      if (next !== null || initialDuration !== null) change.duration_minutes = next;
    }
    if (canEditPrice && values.price !== opened?.price) {
      const next = values.price.trim() === "" ? null : parsePriceToMinor(values.price);
      if (next !== null || initialPrice !== null) change.price_minor = next;
    }
    setUnchanged(Object.keys(change).length === 0);
    if (Object.keys(change).length === 0) return;
    try {
      await onSubmit(change);
      form.reset(values);
    } catch (error) {
      reportSubmitError(error, form.setError, t, {
        duration_minutes: "duration",
        price_minor: "price",
      });
    }
  });

  const reset = async () => {
    try {
      await onReset?.();
    } catch (error) {
      reportSubmitError(error, form.setError, t);
    }
  };

  const editable = canEditDuration || canEditPrice;
  // Mirrors the server's destroy policy: reset only if every field the override sets is editable by the user.
  const canReset =
    override != null &&
    (override.duration_minutes == null || canEditDuration) &&
    (override.price_minor == null || canEditPrice);

  return (
    <section
      aria-label={t("catalog.override.title", { branch: branchName })}
      className="grid gap-3 rounded-xl border p-4"
    >
      <div className="grid gap-1">
        <h3 className="font-display text-base font-semibold">
          {t("catalog.override.title", { branch: branchName })}
        </h3>
        {editable ? (
          <p className="text-[0.8125rem] text-muted-foreground">
            {t(override ? "catalog.override.ownNote" : "catalog.override.inheritedNote")}
          </p>
        ) : null}
      </div>

      <Form {...form}>
        <form onSubmit={submit} noValidate className="grid gap-3">
          <div className="grid grid-cols-2 items-start gap-3">
            {canEditDuration ? (
              <FormField
                control={form.control}
                name="duration"
                rules={{ validate: durationValid }}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[0.8125rem] leading-none font-semibold">
                      {t("catalog.override.duration")}
                    </FormLabel>
                    <FormControl>
                      <Input {...field} inputMode="numeric" autoComplete="off" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            ) : (
              <ReadOnlyValue
                label={t("catalog.override.duration")}
                value={t("catalog.services.minutes", { count: effectiveDuration })}
              />
            )}

            {canEditPrice ? (
              <FormField
                control={form.control}
                name="price"
                rules={{ validate: priceValid }}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[0.8125rem] leading-none font-semibold">
                      {t("catalog.override.price", { currency: currencySymbol(service.currency) })}
                    </FormLabel>
                    <FormControl>
                      <Input {...field} inputMode="decimal" autoComplete="off" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            ) : (
              <ReadOnlyValue
                label={t("catalog.override.priceReadOnly")}
                value={formatMinor(effectivePrice, service.currency)}
                hint={editable ? t("catalog.override.priceReadOnlyHint") : undefined}
              />
            )}
          </div>

          {unchanged ? (
            <p role="status" className="text-sm text-muted-foreground">
              {t("catalog.override.nothingChanged")}
            </p>
          ) : null}
          <FormAlert>{form.formState.errors.root?.serverError?.message}</FormAlert>

          {editable ? (
            // Save comes first when stacked, and last (on the right) in a row.
            <div className="flex flex-col gap-1 sm:flex-row-reverse sm:gap-2">
              <Button
                type="submit"
                variant="outline"
                className="h-11 rounded-[10px] border-primary font-bold text-primary"
                loading={form.formState.isSubmitting}
              >
                {t("catalog.override.save")}
              </Button>
              {onReset && canReset ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 rounded-[10px] font-semibold text-muted-foreground"
                  onClick={reset}
                >
                  {t("catalog.override.reset")}
                </Button>
              ) : null}
            </div>
          ) : null}
        </form>
      </Form>
    </section>
  );
}

function ReadOnlyValue({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="grid gap-1">
      <p className="text-sm font-medium">{label}</p>
      <p className="text-sm tabular-nums">{value}</p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
