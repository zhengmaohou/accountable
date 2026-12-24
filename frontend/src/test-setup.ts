import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";

import { setTeamTimeZone } from "./lib/dates";
import { MODE_KEY, setTheme } from "./lib/mode";
import { signInAs } from "./lib/signIn";

afterEach(cleanup);

// Every test starts signed in, with today in the team's time zone, whatever the last one did.
beforeEach(() => {
  signInAs("dana-brooks");
  setTeamTimeZone("America/New_York");
});

// jsdom has no device setting to ask about, so this stands in for it: one answer for
// each question, all of them no until a test says otherwise. See switchDevice.
const answers = new Map<string, MediaQueryList>();
window.matchMedia = (query) => {
  const answer = answers.get(query) ?? (Object.assign(new EventTarget(), { matches: false }) as MediaQueryList);
  answers.set(query, answer);
  return answer;
};

// jsdom keeps storage and the page's own element between tests, so one test's theme
// would otherwise carry into the next.
afterEach(() => {
  answers.forEach((answer) => Object.assign(answer, { matches: false }));
  setTheme("light");
  localStorage.removeItem(MODE_KEY);
  delete document.documentElement.dataset.mode;
  document.documentElement.style.colorScheme = "";
});

// jsdom leaves these out, and Radix and cmdk call them.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= () => undefined;
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => undefined;
