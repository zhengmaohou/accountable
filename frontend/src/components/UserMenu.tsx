import { Check, LogOut, Monitor, Moon, Sun, User, type LucideIcon } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useId, useState } from "react";

import { currentTheme, setTheme, type Theme } from "../lib/mode";
import type { Person } from "../lib/person";
import { signOut } from "../lib/signIn";

const THEMES: { theme: Theme; label: string; icon: LucideIcon }[] = [
  { theme: "light", label: "Light", icon: Sun },
  { theme: "dark", label: "Dark", icon: Moon },
  { theme: "system", label: "System", icon: Monitor },
];

const ITEM = "flex h-9 cursor-pointer items-center gap-2.5 rounded-control px-2.5 data-highlighted:bg-page";

function ThemeChoice() {
  const [shown, setShown] = useState(currentTheme);
  const headingId = useId();

  function choose(theme: Theme) {
    setTheme(theme);
    setShown(theme);
  }

  return (
    <>
      <DropdownMenu.Label
        id={headingId}
        className="px-2.5 pt-2 pb-1 text-[13px] leading-[18px] font-semibold text-muted"
      >
        Theme
      </DropdownMenu.Label>
      <DropdownMenu.RadioGroup aria-labelledby={headingId} value={shown}>
        {THEMES.map(({ theme, label, icon: Icon }) => (
          <DropdownMenu.RadioItem
            key={theme}
            value={theme}
            onSelect={(event) => {
              event.preventDefault(); // Stays open, so the result can be seen.
              choose(theme);
            }}
            className={ITEM}
          >
            <Icon size={16} aria-hidden="true" />
            {label}
            <DropdownMenu.ItemIndicator className="ml-auto">
              <Check size={15} aria-hidden="true" />
            </DropdownMenu.ItemIndicator>
          </DropdownMenu.RadioItem>
        ))}
      </DropdownMenu.RadioGroup>
    </>
  );
}

function WhoYouAre({ name, email }: Person) {
  return (
    <div className="px-2.5 pt-1.5 pb-1 break-words">
      {name !== email && <div className="font-semibold">{name}</div>}
      <div className="text-[13px] leading-[18px] text-muted">{email}</div>
    </div>
  );
}

/** Who's signed in, the theme and Sign out. There's no person until GET /me has answered. */
export function UserMenu({ person }: { person: Person | undefined }) {
  return (
    // Not modal, because that hides the page's scrollbar and the page would shift.
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        aria-label={person ? `Your menu, ${person.name}` : "Your menu"}
        className="grid size-8 flex-none place-items-center rounded-full bg-ink text-[13px] leading-[18px] font-semibold text-on-won"
      >
        {person ? person.initials : <User size={17} aria-hidden="true" />}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        align="end"
        sideOffset={8}
        className="z-50 w-[240px] rounded-card bg-raised p-1.5 shadow-(--shadow-popover) outline-none"
      >
        {person && <WhoYouAre {...person} />}
        <ThemeChoice />
        <DropdownMenu.Item onSelect={() => void signOut()} className={`mt-2 ${ITEM}`}>
          <LogOut size={16} aria-hidden="true" />
          Sign out
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}
