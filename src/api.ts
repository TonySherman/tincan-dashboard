// Tin Can API client. The browser calls api.tincan.com directly.
//
// The changes this app can make are the functions at the bottom, and nothing else here
// sends one.

import type {
  Availability, CallPage, Contact, DayHours, Device, Line, NewNumber, ScheduleRule, User,
} from "./types";
import { endSession, oneTabAtATime, readSession, startSession, updateSession, type Session } from "./session";

const BASE = (import.meta.env.VITE_API_BASE || "https://api.tincan.com").replace(/\/+$/, "");
const DEVICE_KEY = "tincan-device-id";

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}
export const isSignedOut = (err: unknown) => err instanceof ApiError && err.status === 401;
export const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

interface ErrorBody {
  message?: string;
  error?: string | { message?: string; details?: { message?: string }[] };
}

// Validation errors put the useful part in error.details. Other errors use a plain message.
function describe(body: ErrorBody | null, status: number): string {
  const error = typeof body?.error === "object" ? body.error : null;
  const details = error?.details?.map((d) => d.message).filter(Boolean).join(" ");
  return details || error?.message || body?.message || `Request failed (${status})`;
}

async function request(method: string, path: string, token: string | null, body?: unknown): Promise<unknown> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let res: Response;
  let text: string;
  try {
    res = await fetch(BASE + path, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "omit", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(20_000),
    });
    text = await res.text();
  } catch {
    throw new ApiError("Couldn't reach Tin Can. Check your internet connection and try again.", 0);
  }
  let json: unknown = null;
  try { json = JSON.parse(text); } catch { /* handled below */ }
  if (!res.ok) throw new ApiError(describe(json as ErrorBody | null, res.status), res.status);
  if (json === null && text) throw new ApiError("Tin Can sent a response this app doesn't understand.", res.status);
  return json;
}

// ---------- signing in ----------

// A stable ID for this browser, so each sign-in isn't seen as a new device.
function deviceId(): string {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    // Not crypto.randomUUID: browsers turn it off on plain-HTTP network addresses.
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    id = hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5").toUpperCase();
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

function parseSession(body: unknown): Session {
  const data = (body as { data?: Record<string, unknown> } | null)?.data;
  const { token, token_expires, refresh_token, refresh_token_expires } = data ?? {};
  if (typeof token !== "string" || typeof token_expires !== "number" ||
      typeof refresh_token !== "string" || typeof refresh_token_expires !== "number") {
    throw new ApiError("Tin Can sent a sign-in response this app doesn't understand.", 0);
  }
  return { token, expires: token_expires, refreshToken: refresh_token, refreshExpires: refresh_token_expires };
}

export async function login(email: string, password: string, keep: boolean): Promise<void> {
  startSession(parseSession(await request("POST", "/identity/auth/login", null, { email, password, device: deviceId() })), keep);
}

// ---------- staying signed in ----------

const EARLY = 60; // renew this many seconds before a token runs out
const isFresh = (session: Session) => session.expires - EARLY > Date.now() / 1000;
const signedOut = () => new ApiError("Sign in to continue", 401);

let renewing: Promise<string> | null = null;

// Each refresh token is replaced when it's used, so only one renewal runs at a time.
function renew(oldToken: string): Promise<string> {
  renewing ??= oneTabAtATime(() => renewNow(oldToken)).finally(() => { renewing = null; });
  return renewing;
}

async function renewNow(oldToken: string): Promise<string> {
  const before = readSession();
  if (!before) throw signedOut();
  if (before.token !== oldToken && isFresh(before)) return before.token; // another tab just did it
  let renewed: Session;
  try {
    renewed = parseSession(await request("POST", "/identity/auth/refresh", null, {
      refresh_token: before.refreshToken, device: deviceId(),
    }));
  } catch (err) {
    const now = readSession();
    if (now && now.token !== before.token) return now.token; // another tab got there first
    // Only a refusal ends the session. Being offline or a Tin Can outage doesn't.
    if (!(err instanceof ApiError) || ![400, 401, 403].includes(err.status)) throw err;
    if (now) endSession();
    throw signedOut();
  }
  // Signing out, or into another account, while this was running wins.
  if (readSession()?.token !== before.token) throw signedOut();
  updateSession(renewed);
  return renewed.token;
}

async function authed(method: string, path: string, body?: unknown): Promise<unknown> {
  const session = readSession();
  if (!session) throw signedOut();
  const token = isFresh(session) ? session.token : await renew(session.token);
  try {
    return await request(method, path, token, body);
  } catch (err) {
    if (!isSignedOut(err)) throw err;
  }
  // Tin Can turned the token down without doing anything, so it's safe to send again.
  const newToken = await renew(token);
  try {
    return await request(method, path, newToken, body);
  } catch (err) {
    if (isSignedOut(err) && readSession()?.token === newToken) endSession();
    throw err;
  }
}

// ---------- reads ----------

const data = async <T>(path: string) => ((await authed("GET", path)) as { data: T }).data;
const linePath = (line: Line) => `/subscription/${encodeURIComponent(line.subscription_id)}`;

export const getUser = () => data<User>("/user");
export const getLines = () => data<Line[]>("/subscriptions");
export const getDevices = (line: Line) => data<Device[]>(`${linePath(line)}/devices`);
export const getAvailability = (line: Line) => data<Availability>(`${linePath(line)}/availability`);
export const getSchedule = async (line: Line) =>
  (await data<{ time_conditions: ScheduleRule[] }>(`${linePath(line)}/time-conditions`)).time_conditions;
export const getCallPage = (line: Line, page: number) =>
  data<CallPage>(`${linePath(line)}/cdrs?page=${page}&limit=50&sort_by=start_time&order=desc`);
export const getContacts = async (line: Line, status: "approved" | "pending") =>
  (await data<{ contacts: Contact[] }>(`${linePath(line)}/contacts/v2?request_status=${status}`)).contacts;

/** Whether a number belongs to another Tin Can rather than an ordinary phone. */
export const isTinCan = async (number: string) =>
  (await data<{ results: unknown[] }>(`/contacts?q=${encodeURIComponent(number)}`)).results.length > 0;

// ---------- changes ----------

export const addContact = (line: Line, name: string, phone_number: string) =>
  authed("POST", `${linePath(line)}/contacts`, [{ name, numbers: [{ phone_number, label: "mobile" }] }]);

export const editContact = (line: Line, id: string, name: string, numbers: NewNumber[]) =>
  authed("PATCH", `${linePath(line)}/contact/${encodeURIComponent(id)}`, { name, numbers });

export const deleteContact = (line: Line, id: string) =>
  authed("DELETE", `${linePath(line)}/contact/${encodeURIComponent(id)}`);

/** Replaces the whole week. Days left out are turned off. */
export const saveWeek = (line: Line, availabilities: DayHours[]) =>
  authed("PATCH", `${linePath(line)}/time-condition/by-type`, { type: 3, active: true, availabilities });

/** Stops calls until the given time, or takes them again if there isn't one. */
export const setQuietUntil = (line: Line, until: Date | null) =>
  authed("PATCH", linePath(line), { dnd_enabled: Boolean(until), dnd_until: until?.toISOString() ?? "" });
