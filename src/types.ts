// Only the fields this app uses. The API returns more.

export interface User { time_zone?: string }

export interface Line {
  subscription_id: string;
  caller_id?: string;
  phone_number: string;
  dnd_enabled?: boolean;
  dnd_until?: string;
}

export interface CallRecord {
  call_id: string;
  call_type: "incoming" | "outgoing" | "missed";
  status: string;
  start_time: string;
  duration?: number;
  from_number?: string; from_name?: string; from_avatar?: string;
  to_number?: string; to_name?: string; to_avatar?: string;
}

export interface CallPage { records: CallRecord[]; total: number; totalPages: number }

/** A call record boiled down to the other person, with its local date and time worked out. */
export interface Call {
  id: string;
  kind: CallRecord["call_type"];
  status: string;
  start: string;
  seconds: number;
  name: string;
  number?: string;
  avatar?: string;
  connected: boolean;
  key: string; // local date, YYYY-MM-DD
  minute: number; // local minute of the day
}

export interface Device {
  name?: string;
  device_status?: string;
  telemetry?: {
    wifi_rssi?: number;
    last_connect_at?: string;
    last_disconnect_at?: string;
    firmware_version?: string;
    last_updated_at?: string;
  };
}

export interface Availability { availability: boolean; until?: string }

/** Types: 1 always on, 2 same hours daily, 3 hours per weekday (day 0 is Sunday). */
export interface ScheduleRule {
  type: string;
  name?: string;
  active: boolean;
  available: boolean;
  day?: number;
  start_time?: string;
  end_time?: string;
}

/** What a schedule save sends for each day that's on. */
export interface DayHours { day: number; start_time: string; end_time: string }

export interface NewNumber { phone_number: string; label: string }
export interface ContactNumber extends NewNumber { favorite?: string | null }

export interface Contact {
  id: string;
  name: string;
  avatar?: string;
  contact_numbers: ContactNumber[];
  community_names?: string[];
  communities?: { name: string }[];
}

/** One weekday in the schedule form. Times are HH:MM. */
export interface DayDraft { on: boolean; start: string; end: string }
