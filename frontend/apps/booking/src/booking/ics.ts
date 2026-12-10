const stamp = (instant: string) =>
  new Date(instant)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
// RFC 5545 text: backslash, comma and semicolon are escaped and any line break (CRLF, CR or LF) is written as \n.
const text = (value: string) =>
  value.replace(/[\\,;]/g, (match) => `\\${match}`).replace(/\r\n|\r|\n/g, "\\n");

export interface CalendarEvent {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  location: string;
}

export function calendarFile(event: CalendarEvent, now = new Date()): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Ceiba//Reserva//ES",
    "BEGIN:VEVENT",
    `UID:${event.id}@ceiba`,
    `DTSTAMP:${stamp(now.toISOString())}`,
    `DTSTART:${stamp(event.startsAt)}`,
    `DTEND:${stamp(event.endsAt)}`,
    `SUMMARY:${text(event.title)}`,
    `LOCATION:${text(event.location)}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

export function downloadCalendar(event: CalendarEvent) {
  const url = URL.createObjectURL(new Blob([calendarFile(event)], { type: "text/calendar" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "cita.ics";
  // Attached and released a moment later: some mobile browsers start the download after the click returns, and a URL
  // revoked in the same tick leaves them with nothing.
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
