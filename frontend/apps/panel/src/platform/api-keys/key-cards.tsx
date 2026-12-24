import { useTranslation } from "@ceiba/i18n";
import { Badge, Button } from "@ceiba/ui";
import { describeKey } from "./format";
import type { KeyListProps } from "./key-table";

/** The list on a phone: one card per key. */
export function KeyCards({ keys, onRotate, onRevoke }: KeyListProps) {
  const { t } = useTranslation("apiKeys");
  return (
    <ul className="grid gap-3">
      {keys.map((key) => {
        const said = describeKey(key, t);
        const use = said.lastUse ?? t("neverInSentence");
        const words = { permissions: said.permissions, use };
        // "9:42 a. m." already ends the sentence.
        const summary = use.endsWith(".") ? t("cardSummaryClosed", words) : t("cardSummary", words);
        return (
          <li
            key={key.id}
            aria-label={said.name}
            className="grid gap-2.5 rounded-[14px] border p-3.5 text-sm"
          >
            <div className="flex flex-wrap items-start gap-2.5">
              <span className="min-w-0 flex-1 text-[0.9375rem] font-bold">{said.name}</span>
              <Badge variant={said.ending ? "warning" : "default"}>{said.status}</Badge>
            </div>
            <span className="font-mono text-[0.8125rem] text-muted-foreground">{said.mask}</span>
            <span className="text-muted-foreground">{summary}</span>
            <div className="flex gap-2">
              {key.rotatable ? (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 flex-1 font-bold"
                  aria-label={t("rotateKey", { name: said.name })}
                  onClick={() => onRotate(key)}
                >
                  {t("rotate")}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="destructive-outline"
                className="h-11 flex-1 font-bold"
                aria-label={t("revokeKey", { name: said.name })}
                onClick={() => onRevoke(key)}
              >
                {t("revoke")}
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
