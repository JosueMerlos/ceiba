import { useTranslation } from "@ceiba/i18n";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@ceiba/ui";

/** Its words live only in the `invitation` catalog, so they change without touching this. */
export function PrivacyNotice({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
}) {
  const { t } = useTranslation(["invitation", "common"]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t("common:close")}>
        <DialogHeader>
          <DialogTitle>{t("invitation:privacyNotice.title")}</DialogTitle>
          <DialogDescription>{t("invitation:privacyNotice.body")}</DialogDescription>
        </DialogHeader>
      </DialogContent>
    </Dialog>
  );
}
