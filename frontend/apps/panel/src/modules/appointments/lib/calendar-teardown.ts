import { destroyCalendar, type Calendar } from "@event-calendar/core";

// The calendar library installs shared document listeners for every instance. Unmounting is asynchronous, so a calendar
// mounted before the previous one finished leaving would stop receiving clicks. Both adapters (agenda and schedule)
// share this one chain: the modal with the schedule can be left straight into the agenda.
let teardown: Promise<unknown> = Promise.resolve();

/** Resolves once every calendar asked to unmount before this call has been destroyed. */
export function afterPendingTeardown(): Promise<void> {
  return teardown.then(() => undefined);
}

/** Queues the destruction of a calendar; mounts wait for it through `afterPendingTeardown`. */
export function teardownCalendar(calendar: Calendar): void {
  teardown = teardown.then(() => destroyCalendar(calendar));
}
