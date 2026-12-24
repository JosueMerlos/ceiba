import { describeError } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button, toast } from "@ceiba/ui";
import { useTeamMutations } from "./api";

/** One per invitation, so that each waits for its own answer and reports it. */
export function ResendButton({ id, size = "sm" }: { id: string; size?: "sm" | "lg" }) {
  const { t } = useTranslation(["team", "errors"]);
  const { resend } = useTeamMutations();
  return (
    <Button
      type="button"
      variant="outline"
      size={size}
      loading={resend.isPending}
      onClick={() =>
        resend.mutate(id, {
          onSuccess: () => toast.success(t("team:resent")),
          onError: (error) => toast.error(describeError(error, t)),
        })
      }
    >
      {t("team:resend")}
    </Button>
  );
}
