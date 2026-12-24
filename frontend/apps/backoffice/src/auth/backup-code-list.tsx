import { useTranslation } from "@ceiba/i18n";
import { Button } from "@ceiba/ui";

interface BackupCodeListProps {
  codes: string[];
  onCopied(): void;
  onCopyFailed(): void;
}

export function BackupCodeList({ codes, onCopied, onCopyFailed }: BackupCodeListProps) {
  const { t } = useTranslation("backoffice");
  const text = codes.join("\n");

  const copy = () => navigator.clipboard.writeText(text).then(onCopied, onCopyFailed);

  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = Object.assign(document.createElement("a"), {
      href: url,
      download: t("enroll.fileName"),
    });
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid gap-2.5">
      <p className="font-semibold">{t("enroll.codesTitle")}</p>
      <p className="text-[0.8125rem] text-muted-foreground">{t("enroll.codesHelp")}</p>
      <ul className="grid grid-cols-2 gap-2 rounded-lg bg-muted p-3 text-sm font-bold tracking-wide sm:grid-cols-4">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2.5">
        <Button type="button" variant="outline" onClick={download}>
          {t("enroll.download")}
        </Button>
        <Button type="button" variant="outline" onClick={() => void copy()}>
          {t("enroll.copy")}
        </Button>
      </div>
    </div>
  );
}
