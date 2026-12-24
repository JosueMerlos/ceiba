import { unwrap, useApiClient } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Badge, Button } from "@ceiba/ui";
import { useMutation } from "@tanstack/react-query";
import { Eye } from "lucide-react";
import { useEffect, useState } from "react";
import type { SupportSession } from "./create-support-app";
import { clock } from "./clock";

export function SupportStrip({
  session,
  onExpire,
  leave,
}: {
  session: SupportSession;
  onExpire(): void;
  leave(url: string): void;
}) {
  const { t } = useTranslation("support");
  const client = useApiClient();
  const [now, setNow] = useState(() => Date.now());
  const remaining = Date.parse(session.expires_at) - now;
  const exit = useMutation({
    mutationFn: async () => {
      const result = await client.DELETE("/api/v1/support/session", {
        params: {
          header: { "X-Ceiba-Support-Grant": session.grant_id, "X-CSRF-Token": "" },
        },
      });
      if (result.error !== undefined) await unwrap(Promise.resolve(result));
    },
    onSuccess: () => leave(session.backoffice_url),
  });

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (remaining <= 0) onExpire();
  }, [remaining, onExpire]);

  return (
    <section
      aria-label={t("mode")}
      className="m-2 mb-0 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-highlight py-2 pr-2.5 pl-4 text-sm text-highlight-foreground"
    >
      <span className="flex items-center gap-2 font-bold">
        <Eye aria-hidden="true" className="size-4" />
        {t("mode")}
      </span>
      <Badge className="bg-foreground font-bold text-highlight">{t("readOnly")}</Badge>
      <span className="font-semibold">{session.organization.name}</span>
      <span className="tabular-nums">
        {t("expiresAt", {
          time: clock(session.expires_at),
          minutes: Math.max(0, Math.ceil(remaining / 60_000)),
        })}
      </span>
      <span className="min-w-0 flex-1 truncate" title={session.reason}>
        {t("reason", { reason: session.reason })}
      </span>
      <Button
        type="button"
        variant="dark"
        size="sm"
        loading={exit.isPending}
        onClick={() => exit.mutate()}
      >
        {t("exit")}
      </Button>
    </section>
  );
}
