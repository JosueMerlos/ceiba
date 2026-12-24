import { useRevokeGrantMutation, type PlatformSupportGrant } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ceiba/ui";
import { dayAndTime, duration } from "./format";

const COLUMNS = ["operator", "reason", "since", "duration", "screens"] as const;

export function GrantsTable({
  organizationId,
  grants,
}: {
  organizationId: string;
  grants: PlatformSupportGrant[];
}) {
  const { t } = useTranslation("backoffice");
  const revoke = useRevokeGrantMutation(organizationId);

  if (grants.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("organization.noGrants")}</p>;
  }

  return (
    <div className="overflow-hidden rounded-xl border">
      <Table>
        <TableHeader className="bg-muted">
          <TableRow>
            {COLUMNS.map((column) => (
              <TableHead key={column}>{t(`organization.columns.${column}`)}</TableHead>
            ))}
            <TableHead>
              <span className="sr-only">{t("organization.columns.actions")}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {grants.map((grant) => (
            <TableRow key={grant.id}>
              <TableCell className="font-semibold">{grant.operator}</TableCell>
              <TableCell className="max-w-xs whitespace-normal">{grant.reason}</TableCell>
              <TableCell>{dayAndTime(grant.created_at)}</TableCell>
              <TableCell>{duration(grant.duration_minutes)}</TableCell>
              <TableCell>{grant.screens_viewed}</TableCell>
              <TableCell className="text-right">
                {grant.status === "active" ? (
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={t("organization.revokeOf", { operator: grant.operator })}
                    loading={revoke.isPending && revoke.variables === grant.id}
                    onClick={() => revoke.mutate(grant.id)}
                  >
                    {t("organization.revoke")}
                  </Button>
                ) : null}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
