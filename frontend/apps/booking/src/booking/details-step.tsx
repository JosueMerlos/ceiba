import { formatList, Trans, useTranslation } from "@ceiba/i18n";
import { groupDigits, whatsappLink } from "../flow/format";
import { isValidEmail } from "../flow/model";
import type { BookingFlow } from "../flow/use-booking-flow";
import { useWhenShort, useWithLine } from "../flow/use-summary-lines";
import { ClockIcon } from "./icons";
import { PersonAvatar } from "./person-avatar";
import { ui } from "./ui";

const REJECTED_LABELS = {
  "customer.full_name": "details.rejectedName",
  "customer.phone": "details.rejectedPhone",
  "customer.email": "details.rejectedEmail",
  notes: "details.rejectedNote",
} as const;

/** Names what the server refused; anything it did not name keeps the general message. */
function useRejectedMessage(fields: readonly string[]) {
  const { t } = useTranslation("booking");
  const known = fields.filter((field): field is keyof typeof REJECTED_LABELS =>
    Object.hasOwn(REJECTED_LABELS, field),
  );
  if (known.length === 0 || known.length < fields.length) return t("details.rejected");
  return t("details.rejectedFields", {
    list: formatList([...new Set(known)].map((field) => t(REJECTED_LABELS[field]))),
  });
}

export function DetailsStep({ flow, wide = false }: { flow: BookingFlow; wide?: boolean }) {
  const { t } = useTranslation("booking");
  const { state, editDetails: set, branch, page } = flow;
  const whenShort = useWhenShort(flow);
  const withLine = useWithLine(flow);
  const who = flow.chosenProfessional ?? flow.assigned;
  const companyName = page.branding.brand_name ?? page.company.name;
  const hasEmail = state.email.trim() !== "" && isValidEmail(state.email);
  const { submission } = state;
  const rejectedMessage = useRejectedMessage(
    submission.status === "rejected" ? submission.fields : [],
  );

  return (
    <div className={`flex flex-col ${wide ? "gap-6" : "gap-4 px-4 pt-4 pb-5"}`}>
      {/* On a computer «Su cita» says who and when, and the step indicator leads back to them. */}
      {!wide && (
        <div className="flex items-center gap-3 rounded-xl border border-border py-2.5 pr-1.5 pl-3">
          {who && <PersonAvatar name={who.display_name} />}
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-sm font-bold">{whenShort}</span>
            <span className="text-[13px] text-muted-foreground">
              {flow.chosen.map((service) => service.name).join(" + ")}
            </span>
            <span className={ui.hint}>{withLine}</span>
          </span>
          <button type="button" onClick={() => window.history.back()} className={ui.link}>
            {t("header.change")}
          </button>
        </div>
      )}

      {submission.status === "limited" && (
        <div role="alert" className={`${ui.notice} flex-col px-3.5`}>
          <span className="flex gap-2.5">
            <span className="mt-px">
              <ClockIcon />
            </span>
            <span>
              <strong>{t("details.limitedStrong")}</strong> {t("details.limitedText")}
            </span>
          </span>
          {branch.phone_e164 && (
            <a
              href={whatsappLink(branch.phone_e164)}
              target="_blank"
              rel="noopener noreferrer"
              className={`${ui.soft} flex items-center justify-center no-underline`}
            >
              {t("details.writeWhatsapp")}
            </a>
          )}
        </div>
      )}
      {(submission.status === "failed" || submission.status === "rejected") && (
        <p role="alert" className={`m-0 ${ui.notice}`}>
          {submission.status === "rejected" ? rejectedMessage : t("details.failed")}
        </p>
      )}

      <div className="flex flex-col gap-1">
        <h1 className={wide ? ui.headingWide : "m-0 font-display text-[22px] font-semibold"}>
          {t("details.title")}
        </h1>
        <p className={`m-0 text-muted-foreground ${wide ? "" : "text-sm"}`}>{t("details.hint")}</p>
      </div>

      <div className={wide ? "grid grid-cols-2 items-start gap-x-5 gap-y-4" : "contents"}>
        <label className="flex flex-col gap-1.5">
          <span className={ui.label}>{t("details.name")}</span>
          <input
            type="text"
            autoComplete="name"
            maxLength={120}
            value={state.name}
            onChange={(event) => set({ name: event.target.value })}
            placeholder={t("details.namePlaceholder")}
            className={ui.input}
          />
        </label>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="booking-phone" className={ui.label}>
            {t("details.phone")}
          </label>
          <div className="flex gap-2">
            <span className="flex h-12 shrink-0 items-center rounded-[10px] border border-input bg-muted/50 px-3 font-semibold text-muted-foreground">
              {t("details.phonePrefix")}
            </span>
            <input
              id="booking-phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              value={groupDigits(state.phone)}
              onChange={(event) =>
                set({ phone: event.target.value.replace(/\D/g, "").slice(0, 8) })
              }
              placeholder={t("details.phonePlaceholder")}
              className={ui.input}
            />
          </div>
          <span className={ui.hint}>{t("details.phoneNotice")}</span>
        </div>

        <label className="flex flex-col gap-1.5">
          <span>
            <span className={ui.label}>{t("details.email")}</span>{" "}
            <span className={ui.hint}>{t("details.optional")}</span>
          </span>
          <input
            type="email"
            inputMode="email"
            autoComplete="email"
            maxLength={254}
            value={state.email}
            onChange={(event) => set({ email: event.target.value.trim() })}
            placeholder={t("details.emailPlaceholder")}
            className={ui.input}
          />
        </label>

        {state.noteOpen ? (
          <label className="flex flex-col gap-1.5">
            <span>
              <span className={ui.label}>{t("details.note")}</span>{" "}
              <span className={ui.hint}>{t("details.optional")}</span>
            </span>
            <textarea
              rows={3}
              maxLength={500}
              value={state.note}
              onChange={(event) => set({ note: event.target.value })}
              placeholder={t("details.notePlaceholder")}
              className="w-full resize-none rounded-[10px] border border-input bg-background px-3 py-2.5 text-base text-foreground"
            />
          </label>
        ) : (
          <button
            type="button"
            onClick={() => set({ noteOpen: true })}
            className={`${ui.link} self-start justify-self-start px-0.5`}
          >
            {t("details.addNote")}
          </button>
        )}
      </div>

      <fieldset
        className={`m-0 rounded-xl border border-border ${
          wide
            ? "grid grid-cols-2 gap-x-6 gap-y-3.5 px-[18px] pt-3.5 pb-4"
            : "flex flex-col gap-3 px-3.5 pt-3 pb-3.5"
        }`}
      >
        <legend className="px-1.5 text-sm font-bold">{t("details.reminders")}</legend>
        <Reminder
          checked={state.remindWhatsapp}
          onChange={() => set({ remindWhatsapp: !state.remindWhatsapp })}
          title={t("details.remindWhatsapp")}
          hint={t("details.remindWhatsappHint")}
        />
        {hasEmail && (
          <Reminder
            checked={state.remindEmail}
            onChange={() => set({ remindEmail: !state.remindEmail })}
            title={t("details.remindEmail")}
            hint={t("details.remindEmailHint", { email: state.email })}
          />
        )}
      </fieldset>

      <p className="m-0 text-[13px] leading-normal text-muted-foreground">
        <Trans
          t={t}
          i18nKey="details.privacy"
          values={{ name: companyName }}
          components={{
            notice: (
              <button
                type="button"
                onClick={() => flow.openSheet("notice")}
                className="border-0 bg-transparent p-0 text-[13px] font-bold text-primary underline"
              />
            ),
          }}
        />
      </p>
    </div>
  );
}

function Reminder({
  checked,
  onChange,
  title,
  hint,
}: {
  checked: boolean;
  onChange: () => void;
  title: string;
  hint: string;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        className="mt-px size-[22px] shrink-0 accent-primary"
      />
      <span className="flex flex-col gap-0.5">
        <span className="font-semibold">{title}</span>
        <span className={`leading-snug ${ui.hint}`}>{hint}</span>
      </span>
    </label>
  );
}
