import { state } from "./state";

type When = string | number | Date;

// Dates show in the account's time zone, not the browser's.
const formatter = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { timeZone: state.user?.time_zone || undefined, ...options });
const text = (date: When, options: Intl.DateTimeFormatOptions) => formatter(options).format(new Date(date));

export const time = (date: When) => text(date, { hour: "numeric", minute: "2-digit" });
export const day = (date: When) => text(date, { weekday: "short", month: "short", day: "numeric" });

/** Local calendar day and minute of the day. */
export function localParts(date: When): { key: string; minute: number } {
  const parts = Object.fromEntries(formatter({
    hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(new Date(date)).map((p) => [p.type, p.value]));
  return { key: `${parts.year}-${parts.month}-${parts.day}`, minute: Number(parts.hour) * 60 + Number(parts.minute) };
}

export function until(date: When): string {
  const sameDay = localParts(date).key === localParts(Date.now()).key;
  return (sameDay ? "" : day(date) + ", ") + time(date);
}

export function length(seconds: number): string {
  if (seconds < 60) return `${seconds} sec`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} hr ${minutes % 60} min`;
}

export const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Minutes since midnight, from "HH:MM" or "HH:MM:SS". */
export function toMinutes(clock: string): number {
  const [h, m] = clock.split(":");
  return Number(h) * 60 + Number(m);
}

export function phone(number?: string): string {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(number || "");
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : number || "";
}
