import { useTranslation } from "@ceiba/i18n";
import { Button, PageHeader } from "@ceiba/ui";
import { CodeXml, Plus } from "lucide-react";
import { useState } from "react";
import { ForbiddenPage } from "../errors/status-pages";
import { useMe } from "../me/me-provider";
import { useCan } from "../permissions/can";
import { QueryBoundary } from "../ui/query-boundary";
import { useCompactScreen } from "../ui/use-compact-screen";
import { useApiKeys, type ApiKey } from "./api";
import { CreateDialog } from "./create-dialog";
import { KeyCards } from "./key-cards";
import { KeyTable } from "./key-table";
import { RevokeDialog } from "./revoke-dialog";
import { RotateDialog } from "./rotate-dialog";

const MAX_ACTIVE = 2;

type Open = { kind: "create" } | { kind: "rotate" | "revoke"; key: ApiKey };

/** /claves-de-api: the keys other programs use to reach the organization's agenda. */
export function ApiKeysPage() {
  // Without the permission nothing below mounts, so the list is never even asked for.
  return useCan()("platform.api_key.manage") ? <Keys /> : <ForbiddenPage />;
}

function Keys() {
  const { t } = useTranslation("apiKeys");
  const organization = useMe().context.organization!.name;
  const compact = useCompactScreen();
  const query = useApiKeys();
  const [open, setOpen] = useState<Open | null>(null);

  const keys = query.data?.data ?? [];
  const full = keys.length >= MAX_ACTIVE;
  // Without a key already ending, waiting frees nothing.
  const fullNote = keys.some((key) => key.expires_at) ? "limitFull" : "limitFullLasting";
  const close = () => setOpen(null);
  const List = compact ? KeyCards : KeyTable;

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description", { organization })}
        actions={
          keys.length ? (
            <Button
              type="button"
              className="h-11 self-start font-bold aria-disabled:bg-border aria-disabled:text-muted-foreground aria-disabled:shadow-none"
              aria-disabled={full}
              aria-describedby="ak-tope"
              onClick={() => {
                if (!full) setOpen({ kind: "create" });
              }}
            >
              <Plus aria-hidden="true" />
              {t("create")}
            </Button>
          ) : null
        }
      />
      <QueryBoundary
        query={query}
        isEmpty={(loaded) => loaded.data.length === 0}
        empty={<NoKeys onCreate={() => setOpen({ kind: "create" })} />}
      >
        {(loaded) => (
          <div className="grid gap-4.5">
            <List
              keys={loaded.data}
              onRotate={(key) => setOpen({ kind: "rotate", key })}
              onRevoke={(key) => setOpen({ kind: "revoke", key })}
            />
            <p id="ak-tope" className="text-[0.8125rem] text-muted-foreground">
              {t(full ? fullNote : "limitRoom")}
            </p>
          </div>
        )}
      </QueryBoundary>
      {open?.kind === "create" ? <CreateDialog onClose={close} /> : null}
      {open?.kind === "rotate" ? <RotateDialog apiKey={open.key} onClose={close} /> : null}
      {open?.kind === "revoke" ? <RevokeDialog apiKey={open.key} onClose={close} /> : null}
    </>
  );
}

function NoKeys({ onCreate }: { onCreate(): void }) {
  const { t } = useTranslation("apiKeys");
  return (
    <section className="mx-auto grid max-w-110 justify-items-center gap-3.5 px-4 py-10 text-center text-sm">
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center rounded-full bg-accent text-primary"
      >
        <CodeXml className="size-6.5" />
      </span>
      <h2 className="font-display text-[1.375rem] font-semibold">{t("empty.title")}</h2>
      <p className="text-muted-foreground">{t("empty.description")}</p>
      <Button type="button" className="h-11 px-4.5 font-bold" onClick={onCreate}>
        {t("create")}
      </Button>
    </section>
  );
}
