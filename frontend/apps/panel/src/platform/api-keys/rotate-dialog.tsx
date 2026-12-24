import { formatLongDay, useTranslation } from "@ceiba/i18n";
import { Button } from "@ceiba/ui";
import { useState } from "react";
import { Failure } from "../ui/failure";
import { useRotateKey, type ApiKey } from "./api";
import { CreatedDialog } from "./created-dialog";
import { viewerZone } from "./format";
import { ACTION, KeyDialog } from "./key-dialog";

const OVERLAP_MS = 7 * 24 * 3_600_000;

/** Says when the current key stops before issuing the new one, which is then shown once. */
export function RotateDialog({ apiKey, onClose }: { apiKey: ApiKey; onClose(): void }) {
  const { t } = useTranslation(["apiKeys", "common"]);
  const rotate = useRotateKey();
  const [deadline] = useState(() => formatLongDay(Date.now() + OVERLAP_MS, viewerZone()));

  if (rotate.data)
    return (
      <CreatedDialog
        token={rotate.data.data.token}
        onClose={() => {
          rotate.reset();
          onClose();
        }}
      />
    );

  const close = () => {
    if (!rotate.isPending) onClose();
  };

  return (
    <KeyDialog title={t("rotation.title", { name: apiKey.name })} onClose={close}>
      <p className="text-muted-foreground">{t("rotation.explanation")}</p>
      <ol className="list-decimal rounded-xl bg-muted/50 py-3 pr-3.5 pl-8 leading-relaxed">
        <li>
          <strong>{t("rotation.today")}</strong> {t("rotation.todayStep")}
        </li>
        <li>
          <strong>{t("rotation.deadline", { date: deadline })}</strong> {t("rotation.deadlineStep")}
        </li>
      </ol>
      <p className="text-[0.8125rem] text-muted-foreground">{t("rotation.leaked")}</p>
      <Failure error={rotate.error} />
      <div className="flex flex-wrap justify-end gap-2.5">
        <Button type="button" variant="outline" className={ACTION} onClick={close}>
          {t("common:cancel")}
        </Button>
        <Button
          type="button"
          className={ACTION}
          loading={rotate.isPending}
          onClick={() => rotate.mutate(apiKey.id)}
        >
          {t("rotation.submit")}
        </Button>
      </div>
    </KeyDialog>
  );
}
