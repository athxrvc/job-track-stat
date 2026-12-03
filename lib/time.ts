export const appTimeZone = () => process.env.APP_TIMEZONE || "Europe/London";

export function validTimeZone(tz: string | null | undefined): tz is string {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function offsetMs(utc: number, tz: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(utc).map((p) => [p.type, Number(p.value)]),
  );
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - utc;
}

/** "YYYY-MM-DD" (end of day) or "YYYY-MM-DDTHH:mm" in a zone -> instant. Null if invalid. */
export function zonedToUtc(local: string, tz: string): Date | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::\d\d)?)?$/.exec(local.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = [m[1], m[2], m[3], m[4] ?? "23", m[5] ?? "59"].map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  const check = new Date(wall);
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d || h > 23 || mi > 59) return null;
  const first = wall - offsetMs(wall, tz);
  return new Date(wall - offsetMs(first, tz));
}

export function toLocalInput(date: Date | null, tz = appTimeZone()) {
  if (!date) return "";
  const utc = Math.floor(date.getTime() / 1000) * 1000;
  return new Date(utc + offsetMs(utc, tz)).toISOString().slice(0, 16);
}

export function formatDateTime(date: Date | null) {
  return date
    ? new Intl.DateTimeFormat("en-GB", { timeZone: appTimeZone(), dateStyle: "medium", timeStyle: "short" }).format(date)
    : "";
}
