import { useTranslation } from "@ceiba/i18n";
import { cn, Input, Label } from "@ceiba/ui";
import { CircleAlert } from "lucide-react";
import { useId, type ComponentProps, type ReactNode } from "react";

const describedBy = (id: string, help: unknown, error: unknown) =>
  [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;

function FieldError({ id, error }: { id: string; error?: string }) {
  return error ? (
    <p
      id={`${id}-error`}
      role="alert"
      className="flex items-center gap-1.5 text-sm font-semibold text-destructive"
    >
      <CircleAlert aria-hidden="true" className="size-3.5 shrink-0" />
      {error}
    </p>
  ) : null;
}

function FieldLabel({ id, label, optional }: { id: string; label: string; optional?: boolean }) {
  const { t } = useTranslation("backoffice");
  return (
    <Label htmlFor={id} className="gap-1 font-semibold">
      {label}
      {optional ? (
        <span className="font-normal text-muted-foreground"> {t("signUp.optional")}</span>
      ) : null}
    </Label>
  );
}

/**
 * A labelled control with its error, its state (children) and its help, in that order, wired for screen
 * readers. `inset` and `suffix` put fixed text inside the control's border, before or after it; `prefix`,
 * in a box beside it.
 */
export function Field({
  label,
  help,
  error,
  prefix,
  inset,
  suffix,
  optional,
  children,
  className,
  ...input
}: ComponentProps<typeof Input> & {
  label: string;
  help?: ReactNode;
  error?: string;
  prefix?: string;
  inset?: string;
  suffix?: string;
  optional?: boolean;
  children?: ReactNode;
}) {
  const id = useId();
  const control = (
    <Input
      id={id}
      aria-invalid={!!error}
      aria-describedby={describedBy(id, help, error)}
      className={cn(
        (inset || suffix) &&
          "h-full min-w-0 flex-1 border-0 bg-transparent font-semibold shadow-none focus-visible:ring-0",
        inset && "pl-1",
        !suffix && className,
      )}
      {...input}
    />
  );
  return (
    <div className="grid content-start gap-1.5">
      <FieldLabel id={id} label={label} optional={optional} />
      {inset || suffix ? (
        <div
          className={cn(
            "flex h-(--input-height) items-center rounded-(--input-radius) border border-(--input-border) bg-card focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30",
            error && "border-2 border-destructive",
            suffix && className,
          )}
        >
          {inset ? <span className="pl-3.5 text-muted-foreground">{inset}</span> : null}
          {control}
          {suffix ? <span className="pr-3.5 text-muted-foreground">{suffix}</span> : null}
        </div>
      ) : prefix ? (
        <div className="flex gap-2">
          <span className="flex h-(--input-height) items-center rounded-(--input-radius) border bg-muted px-3 text-sm font-semibold text-muted-foreground">
            {prefix}
          </span>
          {control}
        </div>
      ) : (
        control
      )}
      <FieldError id={id} error={error} />
      {children}
      {help ? (
        <p id={`${id}-help`} className="text-xs text-muted-foreground">
          {help}
        </p>
      ) : null}
    </div>
  );
}

export function Choice({
  label,
  value,
  onChange,
  options,
  help,
  error,
}: {
  label: string;
  value: string;
  onChange(value: string): void;
  options: { value: string; label: string }[];
  help?: string;
  error?: string;
}) {
  const id = useId();
  return (
    <div className="grid content-start gap-1.5">
      <FieldLabel id={id} label={label} />
      {/* The platform's own picker: short lists, and the phone's wheel on small screens. */}
      <select
        id={id}
        className="h-(--input-height) rounded-(--input-radius) border border-(--input-border) bg-card px-3 text-base focus-visible:ring-3 focus-visible:ring-ring/30 md:text-sm"
        aria-invalid={!!error}
        aria-describedby={describedBy(id, help, error)}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {help ? (
        <p id={`${id}-help`} className="text-xs text-muted-foreground">
          {help}
        </p>
      ) : null}
      <FieldError id={id} error={error} />
    </div>
  );
}
