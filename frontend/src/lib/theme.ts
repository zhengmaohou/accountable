import { useState } from "react";

export type Theme = "light" | "dark";

// The script in index.html reads this name too, to set the mode before anything is drawn.
const SAVED_AS = "accountable-theme";

function shownTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function show(theme: Theme) {
  if (theme === "dark") document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
}

function save(theme: Theme) {
  try {
    localStorage.setItem(SAVED_AS, theme);
  } catch {
    // The browser won't keep anything, so the choice lasts until the page is reloaded.
  }
}

export function useTheme() {
  const [theme, setTheme] = useState(shownTheme);

  function switchTheme() {
    const next = theme === "dark" ? "light" : "dark";
    show(next);
    save(next);
    setTheme(next);
  }

  return { theme, switchTheme };
}
