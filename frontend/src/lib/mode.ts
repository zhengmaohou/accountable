/** What someone chooses. System is whatever the device is set to. */
export type Theme = "light" | "dark" | "system";

/** The script at the top of index.html reads the same key, so keep the two in step. */
export const MODE_KEY = "accountable-mode";

function darkDevice() {
  return window.matchMedia("(prefers-color-scheme: dark)");
}

/** The choice saved in this browser. Light if there isn't one or it can't be read. */
function savedTheme(): Theme {
  try {
    const saved = localStorage.getItem(MODE_KEY);
    return saved === "dark" || saved === "system" ? saved : "light";
  } catch {
    return "light";
  }
}

// Kept here as well as in storage, which can be off or full.
let theme = savedTheme();

export function currentTheme() {
  return theme;
}

function show() {
  const mode = theme === "dark" || (theme === "system" && darkDevice().matches) ? "dark" : "light";
  const root = document.documentElement;
  root.dataset.mode = mode;
  // Makes the browser's own date pickers, select lists and scrollbars follow.
  root.style.colorScheme = mode;
}

/** Shows the page in this theme, and saves the choice if the browser lets it. */
export function setTheme(chosen: Theme) {
  theme = chosen;
  show();
  try {
    localStorage.setItem(MODE_KEY, chosen);
  } catch {
    // The switch still works until the page is reloaded.
  }
}

/** Keeps System in step with the device while the app is open. */
export function followDevice() {
  darkDevice().addEventListener("change", show);
}
