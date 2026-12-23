import { $ } from "./dom";
import { clearAccount, state, type View } from "./state";

export const viewButtons = () => document.querySelectorAll<HTMLButtonElement>("[data-view]");

export function renderView(): void {
  for (const tab of viewButtons()) {
    const current = tab.dataset.view === state.view;
    $(`${tab.dataset.view}-view`).hidden = !current;
    if (current) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
}

export function setView(view: View): void {
  state.view = view;
  for (const id of ["contact-notice", "quiet-message", "hours-message"]) $(id).textContent = "";
  renderView();
}

export function showSignin(message = ""): void {
  clearAccount();
  $("app").hidden = true;
  $("signin").hidden = false;
  $("signin-error").textContent = message;
}
