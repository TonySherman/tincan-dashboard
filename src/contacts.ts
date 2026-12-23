import { addContact, deleteContact, editContact, getContacts, isSignedOut, isTinCan, messageOf } from "./api";
import { showOnly } from "./calls";
import { $, el, faceFor, input } from "./dom";
import { day, phone } from "./format";
import { currentLine, state } from "./state";
import type { Contact, Line } from "./types";
import { setView, showSignin } from "./view";

const hasLabel = (contact: Contact, label: string) => contact.contact_numbers.some((n) => n.label === label);
const isFriend = (c: Contact) => hasLabel(c, "tincan");
const isCommunity = (c: Contact) => hasLabel(c, "community");
// Only plain phone numbers can be changed. Friends and community members are links to
// other families' accounts, and what changing those does is unknown.
const isEditable = (c: Contact) => c.contact_numbers.length > 0 && !isFriend(c) && !isCommunity(c);
const communityNames = (c: Contact) => c.community_names || (c.communities || []).map((x) => x.name);
const speedDial = (c: Contact) =>
  c.contact_numbers.map((n) => /^speeddial_(\d+)$/.exec(n.favorite || "")?.[1]).find(Boolean);

export async function loadContacts(line: Line): Promise<{ contacts: Contact[]; pending: Contact[] }> {
  const [contacts, pending] = await Promise.all([getContacts(line, "approved"), getContacts(line, "pending")]);
  return { contacts, pending };
}

// ---------- list ----------

function contactRow(contact: Contact, lastCall?: string): HTMLElement {
  const dial = speedDial(contact);
  const facts = [
    contact.contact_numbers.map((n) => phone(n.phone_number)).join(", "),
    dial && `Speed dial ${dial}`,
    lastCall && `Last call ${day(lastCall)}`,
  ].filter(Boolean).join(". ");
  const communities = communityNames(contact).join(", ");
  const actions = el("div", { className: "actions" });
  const add = (text: string, onclick: () => void) =>
    actions.append(el("button", { textContent: text, ariaLabel: `${text}: ${contact.name}`, onclick }));
  if (lastCall) add("See calls", () => { showOnly(contact.name); setView("calls"); });
  if (isEditable(contact)) {
    add("Edit", () => openContact(contact));
    add("Delete", () => openDelete(contact));
  }
  return el("li", {}, faceFor(contact),
    el("div", {},
      el("div", { className: "who", textContent: contact.name }),
      el("div", { className: "quiet", textContent: facts }),
      communities ? el("div", { className: "quiet", textContent: communities }) : null),
    actions);
}

export function renderContacts(): void {
  const query = input("contact-search").value.trim().toLowerCase();
  const digits = query.replace(/\D/g, "");
  const matches = (c: Contact) => !query || [c.name, ...communityNames(c)].some((t) => t.toLowerCase().includes(query)) ||
    (digits && c.contact_numbers.some((n) => (n.phone_number || "").includes(digits)));
  const lastCalls = new Map<string, string>();
  for (const call of state.calls) if (!lastCalls.has(call.name)) lastCalls.set(call.name, call.start);

  const elsewhere = "Manage these in the Tin Can app.";
  const groups = [
    { title: "Waiting for approval", note: "Approve or decline these in the Tin Can app.", list: state.pending },
    { title: "Tin Can friends", note: elsewhere, list: state.contacts.filter(isFriend) },
    { title: "Phone numbers", note: "", list: state.contacts.filter(isEditable) },
    { title: "From your communities", note: elsewhere, list: state.contacts.filter((c) => !isFriend(c) && !isEditable(c)) },
  ].map((g) => ({ ...g, list: g.list.filter(matches).sort((a, b) => a.name.localeCompare(b.name)) }))
    .filter((g) => g.list.length);

  $("contact-groups").replaceChildren(...groups.map(({ title, note, list }) =>
    el("section", {},
      el("h2", { textContent: `${title} (${list.length})` }),
      note ? el("p", { className: "quiet", textContent: note }) : null,
      el("ul", { className: "contacts" }, ...list.map((c) => contactRow(c, lastCalls.get(c.name)))))));
  if (!groups.length) {
    $("contact-groups").append(el("p", { textContent: query ? "No contacts match. Clear the search." : "No contacts yet. Add one to let them call." }));
  }
}

// ---------- dialogs ----------

export function openContact(contact: Contact | null = null): void {
  state.editing = contact;
  $<HTMLFormElement>("contact-form").reset();
  input("contact-name").value = contact?.name || "";
  input("contact-phone").value = phone(contact?.contact_numbers[0]?.phone_number);
  $("contact-title").textContent = contact ? `Edit ${contact.name}` : "Add contact";
  $("contact-save").textContent = contact ? "Save changes" : "Add contact";
  const dial = contact && speedDial(contact);
  $("speed-dial-note").hidden = !dial;
  $("speed-dial-note").textContent = `This contact is speed dial ${dial}. Saving here might clear that, so check it in the Tin Can app afterward.`;
  $("contact-error").textContent = "";
  $<HTMLDialogElement>("contact-dialog").showModal();
}

function openDelete(contact: Contact): void {
  state.editing = contact;
  $("delete-title").textContent = `Delete ${contact.name}?`;
  $("delete-error").textContent = "";
  $<HTMLDialogElement>("delete-dialog").showModal();
}

async function save(): Promise<string> {
  const contact = state.editing;
  const name = input("contact-name").value.trim();
  const typed = input("contact-phone").value;
  const number = (typed.trim().startsWith("+") ? "+" : "") + typed.replace(/\D/g, "");
  if (!contact) {
    if (await isTinCan(number)) {
      throw new Error("This number belongs to a Tin Can. Add it in the Tin Can app so the other family can approve it.");
    }
    await addContact(currentLine(), name, number);
    return `Added ${name}.`;
  }
  const numbers = contact.contact_numbers.map(({ phone_number, label }, i) => ({
    // The form shows a tidied number, so send the original unless it was changed.
    phone_number: i > 0 || typed === phone(phone_number) ? phone_number : number,
    label,
  }));
  await editContact(currentLine(), contact.id, name, numbers);
  return `Saved ${name}.`;
}

async function remove(): Promise<string> {
  const contact = state.editing;
  if (!contact) throw new Error("No contact is selected. Close this and try again.");
  await deleteContact(currentLine(), contact.id);
  return `Deleted ${contact.name}.`;
}

// Runs a change from a dialog, then reloads contacts so the list shows what Tin Can saved.
async function submit(event: SubmitEvent, dialogId: string, errorId: string, change: () => Promise<string>): Promise<void> {
  event.preventDefault();
  const dialog = $<HTMLDialogElement>(dialogId);
  const submitter = dialog.querySelector<HTMLButtonElement>("button:not([data-close])")!;
  const id = state.loadId;
  submitter.disabled = true;
  $(errorId).textContent = "";
  try {
    const notice = await change();
    dialog.close();
    if (id !== state.loadId) return;
    $("contact-notice").textContent = notice;
    try {
      const fresh = await loadContacts(currentLine());
      if (id !== state.loadId) return;
      Object.assign(state, fresh);
      renderContacts();
    } catch (err) {
      if (isSignedOut(err)) throw err;
      $("contact-notice").textContent = `${notice} The list didn't reload, so press Refresh to see it.`;
    }
  } catch (err) {
    if (isSignedOut(err)) {
      dialog.close();
      showSignin("Your session ended. Sign in again.");
    } else $(errorId).textContent = messageOf(err);
  } finally {
    submitter.disabled = false;
  }
}

export const submitContact = (event: SubmitEvent) => submit(event, "contact-dialog", "contact-error", save);
export const submitDelete = (event: SubmitEvent) => submit(event, "delete-dialog", "delete-error", remove);
