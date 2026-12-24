import { unwrap, useApiClient, type components } from "@ceiba/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMe } from "../me/me-provider";

type Schemas = components["schemas"];
export type Team = Schemas["Team"];
export type Member = Team["members"][number];
export type Access = Member["memberships"][number];
export type PendingInvitation = Team["invitations"][number];
export type Grantable = Team["grantable"][number];
export type RoleKey = Grantable["role_keys"][number];

/** Where a role is given, as the API takes it: only the ids that apply to it. */
export interface Destination {
  role_key: string;
  company_id?: string;
  branch_id?: string;
}

const ORGANIZATION = "/api/v1/organizations/{organization_id}";
const CSRF = { "X-CSRF-Token": "" };

export function useTeamQuery() {
  const client = useApiClient();
  const organization = useMe().context.organization!.id;
  return useQuery({
    queryKey: ["team", organization],
    queryFn: () =>
      unwrap(
        client.GET(`${ORGANIZATION}/members`, {
          params: { path: { organization_id: organization } },
        }),
      ),
  });
}

/** Every change of the team, each one reloading it. Errors are shown by whoever asked. */
export function useTeamMutations() {
  const client = useApiClient();
  const organization = useMe().context.organization!.id;
  const queryClient = useQueryClient();
  const options = {
    meta: { silent: true },
    // Also after a refusal: it usually means that what is on screen is no longer so.
    // Only a success waits for the reload: a refusal is told at once.
    onSettled: (_data: unknown, error: unknown) => {
      const reload = queryClient.invalidateQueries({ queryKey: ["team", organization] });
      return error ? undefined : reload;
    },
  };
  const path = { organization_id: organization };

  return {
    invite: useMutation({
      ...options,
      mutationFn: (body: Destination & { email: string; full_name: string }) =>
        unwrap(
          client.POST(`${ORGANIZATION}/invitations`, { params: { path, header: CSRF }, body }),
        ),
    }),
    resend: useMutation({
      ...options,
      mutationFn: (id: string) =>
        unwrap(
          client.POST(`${ORGANIZATION}/invitations/{id}/resend`, {
            params: { path: { ...path, id }, header: CSRF },
          }),
        ),
    }),
    revoke: useMutation({
      ...options,
      mutationFn: (id: string) =>
        unwrap(
          client.DELETE(`${ORGANIZATION}/invitations/{id}`, {
            params: { path: { ...path, id }, header: CSRF },
          }),
        ),
    }),
    change: useMutation({
      ...options,
      mutationFn: ({ id, ...body }: Destination & { id: string }) =>
        unwrap(
          client.PATCH(`${ORGANIZATION}/memberships/{id}`, {
            params: { path: { ...path, id }, header: CSRF },
            body,
          }),
        ),
    }),
    remove: useMutation({
      ...options,
      mutationFn: (id: string) =>
        unwrap(
          client.DELETE(`${ORGANIZATION}/memberships/{id}`, {
            params: { path: { ...path, id }, header: CSRF },
          }),
        ),
    }),
    transfer: useMutation({
      meta: { silent: true },
      // The previous owner's permissions change with it: nothing cached still holds.
      onSuccess: () => queryClient.resetQueries(),
      mutationFn: (body: { user_id: string; organization_name: string; totp_code: string }) =>
        unwrap(
          client.POST(`${ORGANIZATION}/ownership_transfer`, {
            params: { path, header: CSRF },
            body,
          }),
        ),
    }),
  };
}

export function useActivateTwoFactor() {
  const client = useApiClient();
  return {
    start: useMutation({
      meta: { silent: true },
      mutationFn: (password: string) =>
        unwrap(client.POST("/api/v1/auth/totp", { params: { header: CSRF }, body: { password } })),
    }),
    confirm: useMutation({
      meta: { silent: true },
      mutationFn: (totp_code: string) =>
        unwrap(
          client.POST("/api/v1/auth/totp/confirmation", {
            params: { header: CSRF },
            body: { totp_code },
          }),
        ),
    }),
  };
}
