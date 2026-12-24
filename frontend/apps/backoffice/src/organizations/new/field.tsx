import { Input, Label } from "@ceiba/ui";
import { useId, type ComponentProps, type ReactNode } from "react";

const describedBy = (id: string, help: unknown, error: unknown) =>
  [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;

function FieldError({ id, error }: { id: string; error?: string }) {
  return error ? (
    <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
      {error}
    </p>
  ) : null;
}

/** A labelled control with its help and its error, wired for screen readers. */
export function Field({
  label,
  help,
  error,
  prefix,
  children,
  ...input
}: ComponentProps<typeof Input> & {
  label: string;
  help?: ReactNode;
  error?: string;
  prefix?: string;
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        {prefix ? <span className="text-sm text-muted-foreground">{prefix}</span> : null}
        <Input
          id={id}
          aria-invalid={!!error}
          aria-describedby={describedBy(id, help, error)}
          {...input}
        />
      </div>
      {help ? (
        <p id={`${id}-help`} className="text-xs text-muted-foreground">
          {help}
        </p>
      ) : null}
      <FieldError id={id} error={error} />
      {children}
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
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {/* The platform's own picker: short lists, and the phone's wheel on small screens. */}
      <select
        id={id}
        className="h-9 rounded-md border bg-card px-3 text-sm focus-visible:ring-3 focus-visible:ring-ring/30"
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
