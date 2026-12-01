import { useTranslation } from "@ceiba/i18n";
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  ToggleGroup,
  ToggleGroupItem,
} from "@ceiba/ui";
import { ChevronLeft, ChevronRight, Clock, Plus } from "lucide-react";
import { AGENDA_MODES, type AgendaMode } from "../lib/agenda-lens";

// A segmented control like the prototype's: one track, the chosen option raised on it.
const SEGMENT =
  "h-[1.875rem] rounded-lg border-0 bg-transparent px-3 text-[0.8125rem] text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:border-0 data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-xs";

interface AgendaToolbarProps {
  mode: AgendaMode;
  onModeChange(mode: AgendaMode): void;
  canViewResources: boolean;
  onPrevious(): void;
  onToday(): void;
  onNext(): void;
  arrivalsCount: number;
  arrivalsOpen: boolean;
  onToggleArrivals(): void;
  arrivalsPanelId: string;
  onNewAppointment?(): void;
}

export function AgendaToolbar({
  mode,
  onModeChange,
  canViewResources,
  onPrevious,
  onToday,
  onNext,
  arrivalsCount,
  arrivalsOpen,
  onToggleArrivals,
  arrivalsPanelId,
  onNewAppointment,
}: AgendaToolbarProps) {
  const { t } = useTranslation("appointments");
  const isWeek = mode === "week";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ToggleGroup
        value={mode}
        aria-label={t("agenda.viewLabel")}
        onValueChange={(value) => {
          const next = AGENDA_MODES.find((item) => item === value);
          if (next) onModeChange(next);
        }}
        className="h-9 flex-nowrap gap-0 rounded-[0.625rem] bg-sidebar p-[3px]"
      >
        <ToggleGroupItem value="professionals" className={SEGMENT}>
          {t("agenda.viewProfessionals")}
        </ToggleGroupItem>
        {canViewResources ? (
          <ToggleGroupItem value="resources" className={SEGMENT}>
            {t("agenda.viewResources")}
          </ToggleGroupItem>
        ) : null}
        <ToggleGroupItem value="week" className={SEGMENT}>
          {t("agenda.viewWeek")}
        </ToggleGroupItem>
      </ToggleGroup>

      <div className="flex h-9 items-center rounded-[0.625rem] bg-sidebar p-[3px]">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-[1.875rem] rounded-lg"
          aria-label={t(isWeek ? "agenda.previousWeek" : "agenda.previousDay")}
          onClick={onPrevious}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-[1.875rem] rounded-lg bg-background px-3 hover:bg-background"
          onClick={onToday}
        >
          {t("agenda.today")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-[1.875rem] rounded-lg"
          aria-label={t(isWeek ? "agenda.nextWeek" : "agenda.nextDay")}
          onClick={onNext}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>

      <Button
        type="button"
        variant="outline"
        className="h-9 rounded-[0.625rem] px-3 aria-expanded:border-accent-foreground/25 aria-expanded:bg-accent aria-expanded:text-accent-foreground"
        aria-expanded={arrivalsOpen}
        aria-controls={arrivalsPanelId}
        onClick={onToggleArrivals}
      >
        <Clock aria-hidden="true" />
        {t("agenda.arrivals")}
        {arrivalsCount > 0 ? (
          <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground tabular-nums">
            {arrivalsCount}
          </span>
        ) : null}
      </Button>

      {onNewAppointment ? (
        <Button type="button" className="h-9 rounded-[0.625rem] px-3.5" onClick={onNewAppointment}>
          <Plus aria-hidden="true" />
          {t("agenda.newAppointment")}
        </Button>
      ) : null}
    </div>
  );
}

interface WeekProfessionalPickerProps {
  professionals: readonly { id: string; display_name: string }[];
  value: string | null;
  onChange(id: string): void;
}

/** The week shows one person at a time: seven days of everyone would not read. */
export function WeekProfessionalPicker({
  professionals,
  value,
  onChange,
}: WeekProfessionalPickerProps) {
  const { t } = useTranslation("appointments");
  if (professionals.length === 0) return null;
  return (
    <div className="-mt-2 mb-3">
      <Select value={value ?? undefined} onValueChange={onChange}>
        <SelectTrigger className="w-60 rounded-full" aria-label={t("agenda.weekProfessional")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {professionals.map((person) => (
            <SelectItem key={person.id} value={person.id}>
              {person.display_name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
