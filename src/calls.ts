import { getCallPage } from "./api";
import { $, button, el, faceFor, input } from "./dom";
import { count, day, length, localParts, phone, time, toMinutes } from "./format";
import { hoursBand, hoursFor } from "./hours";
import { CALLS_STEP, state } from "./state";
import type { Call, CallRecord, Line } from "./types";

const DAYS_SHOWN = 7;
const MAX_PAGES = 40;
export const RANGE_INPUTS = ["date-from", "date-to", "time-from", "time-to"];

// ---------- data ----------

// The API describes only the other party, in from_* or to_* depending on direction.
function normalize(record: CallRecord): Call {
  const [number, name, avatar] = record.call_type === "outgoing"
    ? [record.to_number, record.to_name, record.to_avatar]
    : [record.from_number, record.from_name, record.from_avatar];
  return {
    id: record.call_id, kind: record.call_type, status: record.status,
    start: record.start_time, seconds: record.duration || 0,
    name: name || phone(number) || "Unknown caller", number, avatar,
    connected: record.status === "completed",
    ...localParts(record.start_time),
  };
}

export async function loadCalls(line: Line): Promise<{ calls: Call[]; total: number }> {
  const byId = new Map<string, Call>(); // a call arriving mid-load shifts pages, which repeats a record
  let page = 1, pages = 1, total = 0;
  do {
    const data = await getCallPage(line, page);
    for (const record of data.records) byId.set(record.call_id, normalize(record));
    pages = data.totalPages;
    total = data.total;
  } while (++page <= Math.min(pages, MAX_PAGES));
  // The API's own order isn't strictly by start time, and the rest of the UI relies on newest first.
  return { calls: [...byId.values()].sort((a, b) => b.start.localeCompare(a.start)), total };
}

function outcome(call: Call): string {
  if (call.connected) return `${call.kind === "outgoing" ? "Called out" : "Answered"}, ${length(call.seconds)}`;
  if (call.kind === "outgoing") return call.status === "voicemail" ? "Called out, reached voicemail" : "Called out, no answer";
  return call.status === "voicemail" ? "Missed, went to voicemail" : "Missed";
}

// Both ends are included. A time range that ends before it starts runs past midnight.
function inRange(call: Call): boolean {
  const dateFrom = input("date-from").value;
  const dateTo = input("date-to").value;
  if ((dateFrom && call.key < dateFrom) || (dateTo && call.key > dateTo)) return false;
  const from = toMinutes(input("time-from").value || "00:00");
  const to = toMinutes(input("time-to").value || "23:59");
  return from <= to ? call.minute >= from && call.minute <= to : call.minute >= from || call.minute <= to;
}

function visibleCalls(): Call[] {
  const query = input("search").value.trim().toLowerCase();
  const digits = query.replace(/\D/g, "");
  const kind = $<HTMLSelectElement>("kind").value;
  return state.calls.filter((c) =>
    (!state.person || c.name === state.person) && inRange(c) &&
    (!kind || (kind === "voicemail" ? c.status === "voicemail" : c.kind === kind)) &&
    (!query || c.name.toLowerCase().includes(query) || (digits && (c.number || "").includes(digits))));
}

interface Person {
  name: string;
  avatar?: string;
  seconds: number;
  talks: number;
  missed: number;
  lastMissed: string; // empty if nothing is waiting
  settled: boolean;
}

function people(): Person[] {
  const byName = new Map<string, Person>();
  for (const call of state.calls) { // newest first
    let p = byName.get(call.name);
    if (!p) {
      p = { name: call.name, avatar: call.avatar, seconds: 0, talks: 0, missed: 0, lastMissed: "", settled: false };
      byName.set(call.name, p);
    }
    if (call.connected) { p.seconds += call.seconds; p.talks++; }
    // Missed calls count as waiting until someone talks to, or tries to call, that person.
    if (call.connected || call.kind === "outgoing") p.settled = true;
    else if (!p.settled) { p.missed++; p.lastMissed ||= call.start; }
  }
  return [...byName.values()];
}

// ---------- filters ----------

export function filtersChanged(): void {
  state.callLimit = CALLS_STEP;
  renderDays();
  renderCalls();
  renderPeople();
}

export function pickPerson(name: string | null): void {
  state.person = state.person === name ? null : name;
  filtersChanged();
}

export function clearRange(): void {
  for (const id of RANGE_INPUTS) input(id).value = "";
  filtersChanged();
}

/** Narrows the list to one person, dropping every other filter. */
export function showOnly(name: string): void {
  for (const id of ["search", "kind"]) input(id).value = "";
  state.person = name;
  clearRange();
}

// ---------- rendering ----------

export function renderDays(): void {
  const shown = new Set(visibleCalls().map((c) => c.id));
  const byDay = Map.groupBy(state.calls, (c) => c.key);
  // Walk calendar days so quiet days still get a row.
  const today = localParts(Date.now()).key;
  const oldest = state.calls.at(-1)?.key || today;
  const from = input("date-from").value;
  const to = input("date-to").value;
  const first = to && to < today ? to : today;
  const last = from > oldest ? from : oldest;
  const keys: string[] = [];
  const cursor = new Date(first + "T00:00:00Z");
  const next = () => cursor.toISOString().slice(0, 10);
  // With no dates picked, fill out a week even if the call history is shorter.
  while (from || to ? next() >= last : keys.length < DAYS_SHOWN || next() >= last) {
    if (!state.allDays && keys.length === DAYS_SHOWN) break;
    keys.push(next());
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  const rows = keys.map((key) => {
    const date = new Date(key + "T00:00:00Z");
    const label = date.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
    const track = el("div", { className: "track" });
    const hours = hoursFor(date.getUTCDay());
    if (hours) track.append(hoursBand(...hours));
    for (const call of (byDay.get(key) || []).toReversed()) {
      const text = `${call.name}, ${time(call.start)}. ${outcome(call)}`;
      const mark = el("button", {
        className: `mark ${call.kind}${shown.has(call.id) ? "" : " dim"}`,
        title: text, ariaLabel: text, onclick: () => pickPerson(call.name),
      });
      mark.style.left = `${call.minute / 14.4}%`;
      if (call.connected) mark.style.width = `${Math.min(call.seconds / 60, 1440 - call.minute) / 14.4}%`;
      track.append(mark);
    }
    return el("div", { className: "day" }, el("span", { className: "day-name", textContent: label }), track);
  });

  const scale = el("div");
  ["Midnight", "4 AM", "8 AM", "Noon", "4 PM", "8 PM", "Midnight"].forEach((text, i) => {
    const tick = el("span", { textContent: text });
    tick.style.left = `${(i / 6) * 100}%`;
    scale.append(tick);
  });
  $("days").replaceChildren(...rows, el("div", { className: "scale", ariaHidden: "true" }, scale));
  $("more-days").hidden = state.allDays || next() < last;
}

export function renderCalls(): void {
  const calls = visibleCalls();
  const talked = calls.reduce((sum, c) => sum + (c.connected ? c.seconds : 0), 0);
  let summary = calls.length ? `${count(calls.length, "call")}, ${length(talked)} talking` : "No calls match. Try clearing a filter.";
  if (!state.calls.length) summary = "No calls yet.";
  if (state.calls.length < state.total) summary += ` (loaded ${state.calls.length} of ${state.total} calls)`;
  $("calls-summary").textContent = summary;
  $("clear").hidden = !state.person;
  $("clear").textContent = `Clear ${state.person}`;
  $("clear-range").hidden = !RANGE_INPUTS.some((id) => input(id).value);
  button("export").disabled = !calls.length;
  $("calls").replaceChildren(...calls.slice(0, state.callLimit).map((c) =>
    el("li", {},
      el("i", { className: `mark ${c.kind}` }),
      el("div", {},
        el("div", { className: "who", textContent: c.name }),
        el("div", { className: "quiet", textContent: outcome(c) })),
      el("div", { className: "when" },
        el("div", { textContent: time(c.start) }),
        el("div", { className: "quiet", textContent: day(c.start) })))));
  $("more-calls").hidden = calls.length <= state.callLimit;
}

function personRow(person: Person, detail: string): HTMLElement {
  return el("li", {}, el("button", { ariaPressed: String(state.person === person.name), onclick: () => pickPerson(person.name) },
    faceFor(person), el("span", {}, person.name, el("span", { className: "quiet", textContent: detail }))));
}

export function renderPeople(): void {
  const all = people();
  const waiting = all.filter((p) => p.missed).sort((a, b) => b.lastMissed.localeCompare(a.lastMissed));
  const top = all.filter((p) => p.talks).sort((a, b) => b.seconds - a.seconds).slice(0, 8);
  const empty = (text: string) => el("li", { className: "quiet", textContent: text });
  $("callbacks").replaceChildren(...(waiting.length
    ? waiting.map((p) => personRow(p, `${count(p.missed, "missed call")}, last ${day(p.lastMissed)} at ${time(p.lastMissed)}`))
    : [empty("Every missed call has been followed up.")]));
  $("people").replaceChildren(...(top.length
    ? top.map((p) => personRow(p, `${length(p.seconds)} over ${count(p.talks, "call")}`))
    : [empty("No answered calls yet.")]));
}

export function exportCsv(): void {
  // A leading = + - @ would run as a formula in a spreadsheet, so names get a quote prefix.
  const cell = (v: unknown) => `"${String(v ?? "").replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
  const rows = visibleCalls().map((c) => [c.start, c.name, c.number, c.kind, c.status, c.seconds]);
  const csv = [["start_utc", "name", "number", "type", "status", "seconds"], ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv" }));
  el("a", { href: url, download: `tincan-calls-${localParts(Date.now()).key}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
