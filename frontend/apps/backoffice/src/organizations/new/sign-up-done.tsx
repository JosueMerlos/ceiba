import type { PlatformOrganization } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button } from "@ceiba/ui";
import { Check } from "lucide-react";
import { Link } from "react-router";
import { longDate } from "../format";

const NEXT_STEPS = ["accept", "setup", "team", "test"] as const;

export function SignUpDone({
  created,
  onAnother,
}: {
  created: PlatformOrganization;
  onAnother(): void;
}) {
  const { t } = useTranslation("backoffice");
  return (
    <div className="grid max-w-2xl gap-5">
      <div className="flex items-center gap-3.5">
        <span
          aria-hidden="true"
          className="grid size-12 shrink-0 place-items-center rounded-full bg-accent text-primary"
        >
          <Check className="size-6" />
        </span>
        <div className="grid gap-1">
          <h1 className="font-display text-2xl font-semibold">
            {t("signUp.created", { name: created.name })}
          </h1>
          {created.owner_invitation ? (
            <p className="text-muted-foreground">
              {t("signUp.invitationSent", {
                email: created.owner_invitation.email,
                date: longDate(created.owner_invitation.expires_at),
              })}
            </p>
          ) : null}
        </div>
      </div>

      <section aria-labelledby="next-steps" className="grid gap-3 rounded-xl border p-5">
        <h2 id="next-steps" className="text-sm font-bold">
          {t("signUp.nextSteps")}
        </h2>
        <ol className="grid list-decimal gap-2 pl-5 leading-relaxed">
          {NEXT_STEPS.map((key) => (
            <li key={key}>{t(`signUp.nextStepList.${key}`)}</li>
          ))}
        </ol>
      </section>

      <div className="flex flex-wrap gap-2.5">
        <Button asChild>
          <Link to={`/organizaciones/${created.id}`}>{t("signUp.view")}</Link>
        </Button>
        <Button variant="outline" onClick={onAnother}>
          {t("signUp.another")}
        </Button>
      </div>
    </div>
  );
}
