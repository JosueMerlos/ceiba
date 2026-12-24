import { formatRecentUse, useTranslation } from "@ceiba/i18n";
import { ActionDialog, Button, toast } from "@ceiba/ui";
import { Failure } from "../ui/failure";
import { useRevokeKey, type ApiKey } from "./api";
import { viewerZone } from "./format";
import { ACTION } from "./key-dialog";

export function RevokeDialog({ apiKey, onClose }: { apiKey: ApiKey; onClose(): void }) {
  const { t } = useTranslation(["apiKeys", "common"]);
  const revoke = useRevokeKey();
  const use = apiKey.last_used_at
    ? formatRecentUse(apiKey.last_used_at, viewerZone())
    : t("neverInSentence");

  return (
    <ActionDialog
      open
      wide
      onOpenChange={(open) => !open && onClose()}
      busy={revoke.isPending}
      title={t("revocation.title", { name: apiKey.name })}
      cancelLabel={t("common:cancel")}
      description={
        <div className="grid gap-4">
          <p>{t("revocation.explanation")}</p>
          <p className="rounded-xl bg-muted px-3.5 py-3">{t("lastUsed", { use })}</p>
          <Failure error={revoke.error} />
        </div>
      }
      actions={
        <Button
          variant="destructive"
          className={ACTION}
          loading={revoke.isPending}
          onClick={() =>
            revoke.mutate(apiKey.id, {
              onSuccess: () => {
                toast.success(t("revocation.done"));
                onClose();
              },
            })
          }
        >
          {t("revocation.submit")}
        </Button>
      }
    />
  );
}
