// Where the sign-in tokens are kept. "Keep me signed in" uses local storage, which every
// tab shares and which survives closing the browser. Otherwise it's this tab's session storage.

const KEY = "tincan-session";

export interface Session {
  token: string;
  expires: number; // Unix seconds
  refreshToken: string;
  refreshExpires: number;
}

const storeInUse = () => (sessionStorage.getItem(KEY) ? sessionStorage : localStorage);

export function readSession(): Session | null {
  try {
    return JSON.parse(storeInUse().getItem(KEY) ?? "null") as Session | null;
  } catch {
    return null;
  }
}

export function startSession(session: Session, keep: boolean): void {
  sessionStorage.removeItem(KEY);
  (keep ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(session));
}

/** Swaps in renewed tokens, wherever the current ones are. */
export const updateSession = (session: Session) => storeInUse().setItem(KEY, JSON.stringify(session));

export const endSession = () => storeInUse().removeItem(KEY);

/** Calls back when another tab signs this one out. */
export function onSignedOutElsewhere(callback: () => void): void {
  addEventListener("storage", (event) => {
    if (event.storageArea === localStorage && (event.key === KEY || event.key === null) && !readSession()) callback();
  });
}

/** Runs one task at a time across tabs, where the browser allows it (HTTPS or localhost). */
export const oneTabAtATime = <T>(task: () => Promise<T>): Promise<T> =>
  "locks" in navigator ? navigator.locks.request(KEY, task) as Promise<T> : task();
