import { usePlatformSessionQuery } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";

export function HomePage() {
  const { t } = useTranslation("backoffice");
  const staff = usePlatformSessionQuery().data?.data.staff;
  return <h1>{t("shell.greeting", { name: staff?.full_name ?? "" })}</h1>;
}
