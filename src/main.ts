import { getAvailability, getDevices, getLines, getSchedule, getUser, isSignedOut, login, messageOf } from "./api";
import { clearRange, exportCsv, filtersChanged, loadCalls, pickPerson, RANGE_INPUTS, renderCalls, renderDays, renderPeople } from "./calls";
import { loadContacts, openContact, renderContacts, submitContact, submitDelete } from "./contacts";
import { renderDevices } from "./devices";
import { $, button, el, input } from "./dom";
import { phone, until } from "./format";
import { endQuiet, isQuiet, quietUntil, renderSchedule, saveHours, setSchedule, startQuiet, undoHours, updateButtons } from "./schedule";
import { endSession, onSignedOutElsewhere } from "./session";
import { CALLS_STEP, state, type View } from "./state";
import { renderView, setView, showSignin, viewButtons } from "./view";

// ---------- loading ----------

function renderHeader(): void {
  const { line, availability } = state;
  $("line-name").textContent = line?.caller_id || "Tin Can";
  $("line-number").textContent = phone(line?.phone_number);
  let status = "";
  if (isQuiet()) status = `Quiet mode is on${quietUntil()}`;
  else if (availability) {
    status = availability.availability ? "Taking calls" : "Not taking calls";
    if (availability.until) status += ` until ${until(availability.until)}`;
  }
  $("line-status").textContent = status;
  $("line-select").hidden = state.lines.length < 2;
  $("line-select").replaceChildren(...state.lines.map((l) =>
    el("option", { value: l.subscription_id, textContent: l.caller_id || phone(l.phone_number), selected: l === line })));
}

function render(): void {
  renderHeader();
  renderView();
  renderDays();
  renderCalls();
  renderPeople();
  renderDevices();
  renderContacts();
  renderSchedule();
}

async function load(): Promise<void> {
  const id = ++state.loadId;
  button("refresh").disabled = true;
  $("app-error").textContent = "";
  try {
    const [user, lines] = await Promise.all([getUser(), getLines()]);
    if (id !== state.loadId) return;
    const line = lines.find((l) => l.subscription_id === state.line?.subscription_id) || lines[0] || null;
    Object.assign(state, { user, lines, line });
    $("signin").hidden = true;
    $("app").hidden = false;
    if (!line) throw new Error("This account has no phone lines yet. Set one up in the Tin Can app, then refresh.");

    // One part failing still shows the rest. The first failure is reported once it's all drawn.
    const failures: unknown[] = [];
    const or = <T, F>(promise: Promise<T>, fallback: F) =>
      promise.catch((err: unknown) => { failures.push(err); return fallback; });
    const [calls, devices, schedule, availability, contacts] = await Promise.all([
      or(loadCalls(line), { calls: [], total: 0 }),
      or(getDevices(line), []),
      or(getSchedule(line), []),
      or(getAvailability(line), null),
      or(loadContacts(line), { contacts: [], pending: [] }),
    ]);
    if (id !== state.loadId) return;
    setSchedule(schedule);
    Object.assign(state, { ...calls, ...contacts, devices, availability });
    render();
    if (failures.length) throw failures.find(isSignedOut) ?? failures[0];
  } catch (err) {
    if (id !== state.loadId) return;
    if (isSignedOut(err)) showSignin(state.user ? "Your session ended. Sign in again." : "");
    else if ($("app").hidden) showSignin(messageOf(err));
    else $("app-error").textContent = `Some information didn't load. ${messageOf(err)}`;
  } finally {
    if (id === state.loadId || $("app").hidden) button("refresh").disabled = false;
  }
}

// Runs a schedule change, then reloads so the page shows what Tin Can saved.
async function changeSchedule(buttonId: string, messageId: string, change: () => Promise<string>): Promise<void> {
  const show = (text: string, failed = false) => {
    $(messageId).textContent = text;
    $(messageId).classList.toggle("error", failed);
  };
  show("");
  button(buttonId).disabled = true;
  try {
    const done = await change();
    await load();
    if (state.line) show(done);
  } catch (err) {
    if (isSignedOut(err)) showSignin("Your session ended. Sign in again.");
    else show(messageOf(err), true);
  } finally {
    button(buttonId).disabled = false;
    updateButtons();
  }
}

// ---------- events ----------

$("signin-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  button("signin-button").disabled = true;
  $("signin-error").textContent = "";
  try {
    await login(input("email").value, input("password").value, input("keep").checked);
    input("password").value = "";
    await load();
  } catch (err) {
    $("signin-error").textContent = messageOf(err);
  } finally {
    button("signin-button").disabled = false;
  }
});
$("signout").addEventListener("click", () => { endSession(); showSignin(); });
onSignedOutElsewhere(() => showSignin("You signed out in another tab."));
$("refresh").addEventListener("click", load);
$("line-select").addEventListener("change", () => {
  const id = $<HTMLSelectElement>("line-select").value;
  Object.assign(state, { line: state.lines.find((l) => l.subscription_id === id) || null, person: null, draft: null });
  void load();
});
for (const tab of viewButtons()) tab.addEventListener("click", () => setView(tab.dataset.view as View));

for (const id of ["search", "kind", ...RANGE_INPUTS]) $(id).addEventListener("input", filtersChanged);
$("clear-range").addEventListener("click", clearRange);
$("clear").addEventListener("click", () => pickPerson(state.person));
$("export").addEventListener("click", exportCsv);
$("more-days").addEventListener("click", () => { state.allDays = true; renderDays(); });
$("more-calls").addEventListener("click", () => { state.callLimit += CALLS_STEP; renderCalls(); });

$("contact-search").addEventListener("input", renderContacts);
$("add-contact").addEventListener("click", () => openContact());
$("contact-form").addEventListener("submit", submitContact);
$("delete-form").addEventListener("submit", submitDelete);
for (const close of document.querySelectorAll("[data-close]")) {
  close.addEventListener("click", () => close.closest("dialog")?.close());
}

$("quiet-form").addEventListener("submit", (event) => {
  event.preventDefault();
  void changeSchedule("quiet-start", "quiet-message", () => startQuiet(Number($<HTMLSelectElement>("quiet-minutes").value)));
});
$("quiet-end").addEventListener("click", () => changeSchedule("quiet-end", "quiet-message", endQuiet));
$("hours-form").addEventListener("submit", (event) => {
  event.preventDefault();
  void changeSchedule("hours-save", "hours-message", saveHours);
});
$("hours-undo").addEventListener("click", undoHours);

void load();
