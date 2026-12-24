import { useTranslation } from "@ceiba/i18n";
import { problemText } from "../forms/problem-text";

/** Why the server refused what was just asked, read where it was asked. */
export function Failure({ error }: { error: unknown }) {
  const { t } = useTranslation("errors");
  if (!error) return null;
  return (
    <p role="alert" className="text-sm font-medium text-destructive">
      {problemText(error, t)}
    </p>
  );
}
