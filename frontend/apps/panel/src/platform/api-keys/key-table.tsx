import { useTranslation } from "@ceiba/i18n";
import {
  Badge,
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ceiba/ui";
import type { ApiKey } from "./api";
import { describeKey } from "./format";

export interface KeyListProps {
  keys: ApiKey[];
  onRotate(key: ApiKey): void;
  onRevoke(key: ApiKey): void;
}

export function KeyTable({ keys, onRotate, onRevoke }: KeyListProps) {
  const { t } = useTranslation("apiKeys");
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t("columns.key")}</TableHead>
          <TableHead>{t("columns.permissions")}</TableHead>
          <TableHead>{t("columns.created")}</TableHead>
          <TableHead>{t("columns.lastUse")}</TableHead>
          <TableHead>{t("columns.status")}</TableHead>
          <TableHead className="text-right">{t("columns.actions")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {keys.map((key) => {
          const said = describeKey(key, t);
          return (
            <TableRow key={key.id} className="border-t border-b-0">
              <TableCell className="py-3.5">
                <span className="grid gap-0.5">
                  <span className="font-semibold">{said.name}</span>
                  <span className="font-mono text-[0.8125rem] text-muted-foreground">
                    {said.mask}
                  </span>
                </span>
              </TableCell>
              <TableCell className="text-muted-foreground">{said.permissions}</TableCell>
              <TableCell className="text-muted-foreground">{said.created}</TableCell>
              <TableCell className="text-muted-foreground">{said.lastUse ?? t("never")}</TableCell>
              <TableCell>
                <Badge variant={said.ending ? "warning" : "default"}>{said.status}</Badge>
              </TableCell>
              <TableCell className="text-right whitespace-nowrap">
                {key.rotatable ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="font-semibold"
                    aria-label={t("rotateKey", { name: said.name })}
                    onClick={() => onRotate(key)}
                  >
                    {t("rotate")}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="font-semibold text-destructive hover:text-destructive"
                  aria-label={t("revokeKey", { name: said.name })}
                  onClick={() => onRevoke(key)}
                >
                  {t("revoke")}
                </Button>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
