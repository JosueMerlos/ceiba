import type { ReactNode } from "react";

const ALERT_CLASS =
  "rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-sm font-medium text-destructive";

/**
 * Form-level failure (403, 5xx, a 422 with no field of its own). Fields show their own messages. Several messages share
 * one alert, one line each.
 */
export function FormAlert({
  children,
  messages,
}: {
  children?: ReactNode;
  messages?: readonly string[];
}) {
  if (messages) {
    if (messages.length === 0) return null;
    return (
      <div role="alert" className={`grid gap-1 ${ALERT_CLASS}`}>
        {messages.map((message, index) => (
          // Two answers from the server may read the same.
          <p key={index}>{message}</p>
        ))}
      </div>
    );
  }
  if (!children) return null;
  return (
    <p role="alert" className={ALERT_CLASS}>
      {children}
    </p>
  );
}
