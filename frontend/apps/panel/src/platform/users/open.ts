import type { Access, Member, PendingInvitation } from "./api";

/** The dialog the team screen has open, from the table or from a phone's sheet. */
export type Open =
  | { kind: "invite" }
  | { kind: "transfer" }
  | { kind: "change"; member: Member; access: Access }
  | { kind: "remove"; member: Member; access: Access }
  | { kind: "revoke"; invitation: PendingInvitation };
