import type { Availability, Call, Contact, DayDraft, Device, Line, ScheduleRule, User } from "./types";

export const CALLS_STEP = 50;
export type View = "calls" | "contacts" | "schedule";

interface LineData {
  calls: Call[]; // newest first
  total: number;
  devices: Device[];
  schedule: ScheduleRule[];
  availability: Availability | null;
  contacts: Contact[];
  pending: Contact[];
  draft: DayDraft[] | null; // unsaved calling hours
}

const noData = (): LineData => ({
  calls: [], total: 0, devices: [], schedule: [], availability: null, contacts: [], pending: [], draft: null,
});

interface State extends LineData {
  user: User | null;
  lines: Line[];
  line: Line | null;
  person: string | null; // name the call list is narrowed to
  view: View;
  editing: Contact | null;
  allDays: boolean;
  callLimit: number;
  loadId: number; // lets a newer load win over one still in flight
}

export const state: State = {
  user: null, lines: [], line: null, ...noData(),
  person: null, view: "calls", editing: null, allDays: false, callLimit: CALLS_STEP, loadId: 0,
};

export function clearAccount(): void {
  state.loadId++;
  Object.assign(state, { user: null, lines: [], line: null, person: null, editing: null, ...noData() });
}

export function currentLine(): Line {
  if (!state.line) throw new Error("No phone line is loaded. Press Refresh to try again.");
  return state.line;
}
