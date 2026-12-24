import { formatRecentUse, useTranslation } from "@ceiba/i18n";
import { ActionDialog, Button, toast } from "@ceiba/ui";
import { Failure } from "../ui/failure";
import { useRevokeKey, type ApiKey } from "./api";
import { describeKey, viewerZone } from "./format";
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
      className="gap-4 rounded-[18px] sm:max-w-135"
      titleClassName="text-[1.375rem]"
      cancelClassName={ACTION}
      onOpenChange={(open) => !open && onClose()}
      busy={revoke.isPending}
      // After rotating there are two keys of the same name: the title says which one stops.
      title={t("revocation.title", { name: describeKey(apiKey, t).name })}
      cancelLabel={t("common:cancel")}
      description={
        <div className="grid gap-4">
          <p className="text-muted-foreground">{t("revocation.explanation")}</p>
          <p className="rounded-xl bg-muted/50 px-3.5 py-3 text-muted-foreground">
            {t("lastUsed", { use })}
          </p>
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
