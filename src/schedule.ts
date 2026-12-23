import { getSchedule, saveWeek, setQuietUntil } from "./api";
import { renderDays } from "./calls";
import { $, button, el } from "./dom";
import { toMinutes, until } from "./format";
import { hoursBand } from "./hours";
import { currentLine, state } from "./state";
import type { DayDraft, ScheduleRule } from "./types";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function isQuiet(): boolean {
  if (!state.line?.dnd_enabled) return false;
  const end = state.line.dnd_until;
  return !end || new Date(end) > new Date();
}

export const quietUntil = () => (state.line?.dnd_until ? ` until ${until(state.line.dnd_until)}` : "");

/** The seven weekday rules as form values, Sunday first. */
function weekFrom(schedule: ScheduleRule[]): DayDraft[] {
  return WEEKDAYS.map((_, weekday) => {
    const rule = schedule.find((r) => r.type === "3" && r.day === weekday);
    return { on: Boolean(rule?.available), start: rule?.start_time?.slice(0, 5) || "09:00", end: rule?.end_time?.slice(0, 5) || "19:00" };
  });
}
const sameWeek = (a: DayDraft[], b: DayDraft[]) => JSON.stringify(a) === JSON.stringify(b);
const isWeekly = (schedule: ScheduleRule[]) => schedule.some((r) => r.type === "3" && r.active);

/** Takes in freshly loaded hours. Unsaved edits were based on the old ones, so they go if those changed. */
export function setSchedule(schedule: ScheduleRule[]): void {
  if (!sameWeek(weekFrom(schedule), weekFrom(state.schedule))) state.draft = null;
  state.schedule = schedule;
}

// ---------- rendering ----------

export function renderSchedule(): void {
  const quiet = isQuiet();
  $("quiet-status").textContent = quiet
    ? `On${quietUntil()}. The phone isn't taking calls.`
    : "Off. Turn it on to stop calls for a while without changing the calling hours.";
  $("quiet-minutes").hidden = $("quiet-start").hidden = quiet;
  $("quiet-end").hidden = !quiet;

  // Switching between schedule modes hasn't been seen in the app's traffic, so only
  // the weekday mode can be edited.
  const weekly = isWeekly(state.schedule);
  const active = state.schedule.find((r) => r.active);
  $("hours-form").hidden = !weekly;
  $("hours-other").hidden = weekly;
  $("hours-other").textContent = active
    ? `This line uses "${active.name}". Switch it to the advanced schedule in the Tin Can app to edit hours here.`
    : "The schedule didn't load. Press Refresh to try again.";
  if (weekly) renderHours();
}

function renderHours(): void {
  const week = state.draft || weekFrom(state.schedule);
  $("hours-rows").replaceChildren(...week.map(hoursRow));
  updateButtons();
}

function hoursRow(hours: DayDraft, weekday: number): HTMLElement {
  const name = WEEKDAYS[weekday]!;
  const on = el("input", { type: "checkbox", checked: hours.on });
  const start = el("input", { type: "time", value: hours.start, required: true, ariaLabel: `${name} start` });
  const end = el("input", { type: "time", value: hours.end, required: true, ariaLabel: `${name} end` });
  const copy = el("button", { type: "button", textContent: "Copy to all days", ariaLabel: `Copy ${name}'s hours to all days` });
  const track = el("div", { className: "track" });
  const update = () => {
    start.disabled = end.disabled = copy.disabled = !on.checked;
    track.replaceChildren(...(on.checked && start.value && end.value ? [hoursBand(toMinutes(start.value), toMinutes(end.value))] : []));
  };
  // Typing updates this row in place, so the field being edited keeps focus.
  for (const field of [on, start, end]) {
    field.addEventListener("input", () => {
      editWeek((draft) => { draft[weekday] = { on: on.checked, start: start.value, end: end.value }; });
      update();
    });
  }
  copy.addEventListener("click", () => {
    editWeek((draft) => draft.forEach((d) => { d.start = start.value; d.end = end.value; }));
    renderHours();
  });
  update();
  return el("div", { className: "hours-row" },
    el("label", {}, on, name), el("div", { className: "times" }, start, " to ", end), track, copy);
}

export function updateButtons(): void {
  button("hours-save").disabled = button("hours-undo").disabled = !state.draft;
}

// ---------- changes ----------

function editWeek(change: (draft: DayDraft[]) => void): void {
  const saved = weekFrom(state.schedule);
  const draft = structuredClone(state.draft || saved);
  change(draft);
  state.draft = sameWeek(draft, saved) ? null : draft;
  $("hours-message").textContent = "";
  updateButtons();
}

export function undoHours(): void {
  state.draft = null;
  $("hours-message").textContent = "";
  renderHours();
}

export async function saveHours(): Promise<string> {
  const week = state.draft;
  if (!week) throw new Error("There are no changes to save.");
  if (!week.some((d) => d.on)) throw new Error("Leave at least one day on. To stop calls for a while, use quiet mode.");
  const backwards = week.findIndex((d) => d.on && d.end <= d.start);
  if (backwards >= 0) throw new Error(`${WEEKDAYS[backwards]} needs an end time later than its start time.`);

  // A save replaces the whole week, so don't undo a change made meanwhile in the Tin Can app.
  const line = currentLine();
  const current = await getSchedule(line);
  if (state.line !== line) throw new Error("The page reloaded before saving. Check the hours, then save again.");
  if (!sameWeek(weekFrom(current), weekFrom(state.schedule)) || !isWeekly(current)) {
    Object.assign(state, { schedule: current, draft: null });
    renderSchedule();
    renderDays();
    throw new Error("The schedule was changed somewhere else. The latest hours are showing now, so make your change again.");
  }
  await saveWeek(line, week.flatMap((d, day) =>
    d.on ? [{ day, start_time: `${d.start}:00`, end_time: `${d.end}:00` }] : []));
  state.draft = null;
  return "Saved calling hours.";
}

export async function startQuiet(minutes: number): Promise<string> {
  await setQuietUntil(currentLine(), new Date(Date.now() + minutes * 60_000));
  return "Quiet mode started.";
}

export async function endQuiet(): Promise<string> {
  await setQuietUntil(currentLine(), null);
  return "Quiet mode ended.";
}
