import { useTranslation } from "@ceiba/i18n";
import { nationalPhone, telLink, whatsappLink } from "../flow/format";
import type { BookingFlow } from "../flow/use-booking-flow";
import { useHoursLine } from "./booking-header";
import { BottomSheet } from "./bottom-sheet";
import { ChatIcon, CheckIcon, PhoneIcon } from "./icons";
import { ui } from "./ui";

/** The three short choices that slide up from the bottom: branch, contact and the privacy notice. */
export function BookingSheets({ flow }: { flow: BookingFlow }) {
  const { t } = useTranslation("booking");
  const hoursLine = useHoursLine();
  const { state, page, branch } = flow;
  const name = page.branding.brand_name ?? page.company.name;
  const close = () => flow.set({ sheet: null });
  const titles = {
    branches: t("sheet.branches"),
    contact: t("sheet.contact", { name }),
    notice: t("sheet.notice"),
  };

  return (
    <BottomSheet
      open={state.sheet !== null}
      title={state.sheet ? titles[state.sheet] : ""}
      closeLabel={t("sheet.close")}
      onClose={close}
    >
      {state.sheet === "branches" && (
        <div className="flex flex-col gap-2">
          {page.branches.map((candidate) => {
            const selected = candidate.id === branch.id;
            return (
              <button
                key={candidate.id}
                type="button"
                aria-pressed={selected}
                onClick={() => flow.set({ branchId: candidate.id, sheet: null, slot: null })}
                className={`flex min-h-[72px] w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-foreground ${
                  selected ? ui.selected : ui.idle
                }`}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-semibold">{candidate.name}</span>
                  {candidate.address && <span className={ui.hint}>{candidate.address}</span>}
                  <span className="text-[13px] text-muted-foreground">
                    {hoursLine(candidate, flow.today)}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className={`grid size-6 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground ${selected ? "" : "invisible"}`}
                >
                  <CheckIcon />
                </span>
              </button>
            );
          })}
        </div>
      )}
      {state.sheet === "contact" && branch.phone_e164 && (
        <div className="flex flex-col gap-2.5">
          <a href={telLink(branch.phone_e164)} className={ui.primary}>
            <PhoneIcon />
            {t("sheet.call", { phone: nationalPhone(branch.phone_e164) })}
          </a>
          <a
            href={whatsappLink(branch.phone_e164)}
            target="_blank"
            rel="noopener noreferrer"
            className={ui.secondary}
          >
            <ChatIcon />
            {t("sheet.whatsapp", { phone: nationalPhone(branch.phone_e164) })}
          </a>
        </div>
      )}
      {state.sheet === "notice" && (
        <div className="flex flex-col gap-2.5 overflow-y-auto text-sm leading-normal text-foreground">
          <p className="m-0">{t("sheet.noticeController", { name })}</p>
          <p className="m-0">{t("sheet.noticeUse")}</p>
          <p className="m-0">{t("sheet.noticeRights")}</p>
          <p className={`m-0 text-xs text-muted-foreground`}>{t("sheet.noticeVersion")}</p>
        </div>
      )}
      <button type="button" onClick={close} className={ui.secondary}>
        {state.sheet === "notice" ? t("sheet.understood") : t("sheet.close")}
      </button>
    </BottomSheet>
  );
}
