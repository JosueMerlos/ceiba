import { unwrap, useApiClient, type ApiClient, type components } from "@ceiba/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { customerKeys } from "../../../platform/customers/api";
import type { StatusAction } from "../lib/agenda-actions";
import { agendaKeys } from "./agenda";
import { APPOINTMENTS_BASE as BASE, CSRF, useCatalogScope } from "./shared";
import { summaryKeys } from "./summary";

type Schemas = components["schemas"];
export type AppointmentInput = Schemas["AppointmentInput"];
export type CancellationReason = NonNullable<Schemas["Appointment"]["cancellation_reason"]>;

const APPOINTMENTS = `${BASE}/branches/{branch_id}/appointments` as const;
const APPOINTMENT = `${APPOINTMENTS}/{appointment_id}` as const;

interface WriteContext {
  client: ApiClient;
  branchPath: { organization_id: string; company_id: string; branch_id: string };
}

interface WriteOptions {
  silent?: boolean;
  waitsForAgenda?: boolean;
  networkMode?: "online" | "always";
}

/**
 * A write on the agenda. Whatever its outcome, the agenda is fetched again: it may have changed under the user. So are
 * the customers' appointment lists and figures and the business overview, which count the same appointments.
 */
function useAgendaWrite<Variables, Result>(
  branchId: string,
  write: (context: WriteContext, variables: Variables) => Promise<Result>,
  { silent = false, waitsForAgenda = true, networkMode = "online" }: WriteOptions = {},
) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { organizationId, companyId, path } = useCatalogScope();
  return useMutation({
    mutationFn: (variables: Variables) =>
      write({ client, branchPath: { ...path, branch_id: branchId } }, variables),
    meta: { silent },
    networkMode,
    onSettled: () => {
      const refreshed = Promise.all([
        ...[agendaKeys.all, agendaKeys.availability, agendaKeys.details, summaryKeys.all].map(
          (key) => queryClient.invalidateQueries({ queryKey: key(organizationId, companyId) }),
        ),
        ...[customerKeys.histories, customerKeys.allStats].map((key) =>
          queryClient.invalidateQueries({ queryKey: key(companyId) }),
        ),
      ]);
      return waitsForAgenda ? refreshed : undefined;
    },
  });
}

// The booking modal shows every failure itself, and closes on the answer: waiting for the agenda would let its own hours
// arrive without the one just booked while it is still open. Offline it fails at once: a paused booking would be sent by
// itself when the network is back, maybe long after the call.
const BOOK_TIMEOUT_MS = 15_000;

export const useBookAppointment = (branchId: string) =>
  useAgendaWrite(
    branchId,
    async ({ client, branchPath }, { body, key }: { body: AppointmentInput; key: string }) => {
      // A server that never answers must not leave the modal sending forever: the abort ends in the uncertain flow,
      // whose retry repeats the same body and key.
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), BOOK_TIMEOUT_MS);
      try {
        return await unwrap(
          client.POST(APPOINTMENTS, {
            params: { path: branchPath, header: { ...CSRF, "Idempotency-Key": key } },
            body,
            signal: controller.signal,
          }),
        );
      } finally {
        clearTimeout(timer);
      }
    },
    { silent: true, waitsForAgenda: false, networkMode: "always" },
  );

export const useStatusAction = (branchId: string) =>
  useAgendaWrite(
    branchId,
    ({ client, branchPath }, { id, action }: { id: string; action: StatusAction }) => {
      const params = { path: { ...branchPath, appointment_id: id }, header: CSRF };
      switch (action) {
        case "confirm":
          return unwrap(client.POST(`${APPOINTMENT}/confirm`, { params }));
        case "check_in":
          return unwrap(client.POST(`${APPOINTMENT}/check_in`, { params }));
        case "complete":
          return unwrap(client.POST(`${APPOINTMENT}/complete`, { params }));
        case "no_show":
          return unwrap(client.POST(`${APPOINTMENT}/no_show`, { params }));
      }
    },
  );

export const useCancelAppointment = (branchId: string) =>
  useAgendaWrite(
    branchId,
    ({ client, branchPath }, { id, reason }: { id: string; reason: CancellationReason }) =>
      unwrap(
        client.POST(`${APPOINTMENT}/cancel`, {
          params: { path: { ...branchPath, appointment_id: id }, header: CSRF },
          body: { reason },
        }),
      ),
  );

export interface RescheduleVariables {
  id: string;
  key: string;
  body: { starts_at: string; professional_id?: string };
}

export const useRescheduleAppointment = (branchId: string) =>
  useAgendaWrite(branchId, ({ client, branchPath }, { id, key, body }: RescheduleVariables) =>
    unwrap(
      client.POST(`${APPOINTMENT}/reschedule`, {
        params: {
          path: { ...branchPath, appointment_id: id },
          header: { ...CSRF, "Idempotency-Key": key },
        },
        body,
      }),
    ),
  );

export const useUpdateNotes = (branchId: string) =>
  useAgendaWrite(
    branchId,
    (
      { client, branchPath },
      { id, notes, lockVersion }: { id: string; notes: string | null; lockVersion: number },
    ) =>
      unwrap(
        client.PATCH(APPOINTMENT, {
          params: { path: { ...branchPath, appointment_id: id }, header: CSRF },
          body: { notes, lock_version: lockVersion },
        }),
      ),
  );
