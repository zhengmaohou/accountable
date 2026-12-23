import { Moon, Sun } from "lucide-react";

import { useTheme } from "../lib/theme";

export function ThemeButton() {
  const { theme, switchTheme } = useTheme();
  const other = theme === "dark" ? "light" : "dark";
  const OtherIcon = other === "dark" ? Moon : Sun;
  return (
    <button
      type="button"
      className="icon-btn text-ink hover:bg-page"
      aria-label={`Switch to ${other} mode`}
      onClick={switchTheme}
    >
      <OtherIcon size={17} aria-hidden="true" />
    </button>
  );
}
