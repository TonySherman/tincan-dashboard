import { el } from "./dom";
import { toMinutes } from "./format";
import { state } from "./state";

/** When the line takes calls on a weekday (0 is Sunday), in minutes since midnight. */
export function hoursFor(weekday: number): [from: number, to: number] | null {
  const rules = state.schedule.filter((r) => r.active && r.available);
  if (rules.some((r) => r.type === "1")) return [0, 1440];
  const rule = rules.find((r) => r.type === "2" || (r.type === "3" && r.day === weekday));
  if (!rule?.start_time || !rule.end_time) return null;
  return [toMinutes(rule.start_time), toMinutes(rule.end_time)];
}

/** The shaded part of a day's timeline. */
export function hoursBand(from: number, to: number): HTMLElement {
  const band = el("i", { className: "hours" });
  band.style.left = `${from / 14.4}%`;
  band.style.width = `${Math.max(0, to - from) / 14.4}%`;
  return band;
}
