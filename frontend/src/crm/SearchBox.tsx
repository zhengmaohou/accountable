import { Command } from "cmdk";
import { Search } from "lucide-react";
import { Popover } from "radix-ui";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";

import { useSearch, type DealMatch, type Matches, type RecordKind, type SearchResults } from "./queries";
import { StageChip } from "./StageChip";

const PAUSE_MS = 150;
const LONGEST_SEARCH = 100; // The most the backend takes.

/** The text once it's stopped changing for a moment. */
function useSettled(text: string) {
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [text]);
  return settled;
}

/** An organization has only its name, and only a deal has a stage. */
type Match = Pick<DealMatch, "id" | "name"> & Partial<DealMatch>;

type GroupProps = {
  kind: RecordKind;
  heading: string;
  matches: Matches<Match>;
  onChoose: (path: string) => void;
};

function ResultGroup({ kind, heading, matches: { total, items }, onChoose }: GroupProps) {
  if (total === 0) return null;
  return (
    <Command.Group
      heading={
        <div className="flex justify-between px-2.5 pt-2 pb-1 text-[13px] leading-[18px] text-muted">
          <span className="font-semibold">{heading}</span>
          {total > items.length && <span className="num">{`${items.length} of ${total}`}</span>}
        </div>
      }
    >
      {items.map(({ id, name, organization_name, stage }) => (
        <Command.Item
          key={id}
          value={`/${kind}/${id}`}
          onSelect={onChoose}
          className="flex cursor-pointer items-center justify-between gap-3 rounded-control px-2.5 py-1.5 data-[selected=true]:bg-page"
        >
          <span className="min-w-0">
            <span className="block truncate">{name}</span>
            {organization_name && (
              <span className="block truncate text-[13px] leading-[18px] text-muted">{organization_name}</span>
            )}
          </span>
          {stage && <StageChip stage={stage} />}
        </Command.Item>
      ))}
    </Command.Group>
  );
}

function Message({ role, children }: { role: "alert" | "status"; children: ReactNode }) {
  return (
    <p role={role} className="px-2.5 py-1.5 break-words text-muted">
      {children}
    </p>
  );
}

type ResultsProps = {
  text: string;
  results: SearchResults | undefined;
  failed: boolean;
  onChoose: (path: string) => void;
};

function Results({ text, results, failed, onChoose }: ResultsProps) {
  if (failed || !results) return <Message role="alert">Couldn't search. Try again in a moment.</Message>;
  const { organizations, contacts, deals } = results;
  if (organizations.total + contacts.total + deals.total === 0) {
    return <Message role="status">{`No matches for "${text}".`}</Message>;
  }
  return (
    <Command.List label="Search results">
      <ResultGroup kind="organizations" heading="Organizations" matches={organizations} onChoose={onChoose} />
      <ResultGroup kind="contacts" heading="Contacts" matches={contacts} onChoose={onChoose} />
      <ResultGroup kind="deals" heading="Deals" matches={deals} onChoose={onChoose} />
    </Command.List>
  );
}

/** Finds any organization, contact or deal by name, from the top bar. */
export function SearchBox() {
  const [typed, setTyped] = useState("");
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const popupId = useId();
  const navigate = useNavigate();

  const text = typed.trim();
  const settled = useSettled(text);
  const search = useSearch(open ? settled : "");
  // Only ever for exactly what's typed now, so an earlier search can't be mistaken for this one.
  const showing = open && text !== "" && text === settled && !search.isPending;

  function type(value: string) {
    setTyped(value);
    setHighlighted(""); // Lets cmdk start again from the first result.
    setOpen(true);
  }

  function choose(path: string) {
    setTyped("");
    setOpen(false);
    void navigate(path);
  }

  return (
    <Command
      shouldFilter={false}
      label="Search"
      value={highlighted}
      onValueChange={setHighlighted}
      className="w-[240px] flex-none"
    >
      <Popover.Root open={showing} onOpenChange={setOpen}>
        <Popover.Anchor ref={box} className="relative">
          <Search size={16} aria-hidden="true" className="absolute top-[10px] left-3 text-muted" />
          <Command.Input asChild value={typed} onValueChange={type}>
            {/* cmdk calls its input expanded all the time, so what it says is replaced here. */}
            <input
              role="combobox"
              aria-expanded={showing}
              aria-controls={showing ? popupId : undefined}
              {...(!showing && { "aria-activedescendant": undefined })}
              placeholder="Search"
              maxLength={LONGEST_SEARCH}
              onClick={() => setOpen(true)}
              onKeyDown={({ key }) => {
                if (key === "ArrowDown") setOpen(true);
                if (key === "Escape") setOpen(false);
              }}
              // The list closes itself once it's showing. Before then, this stops it opening late.
              onBlur={() => !showing && setOpen(false)}
              className="input h-9 pl-9"
            />
          </Command.Input>
        </Popover.Anchor>
        <Popover.Content
          id={popupId}
          role="presentation"
          align="start"
          sideOffset={8}
          // The keyboard stays in the box, which counts as part of the list.
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onInteractOutside={(event) => {
            if (box.current?.contains(event.target as Node)) event.preventDefault();
          }}
          className="z-50 max-h-(--radix-popover-content-available-height) w-[360px] overflow-y-auto rounded-card bg-raised p-1.5 shadow-(--shadow-popover)"
        >
          <Results text={text} results={search.data} failed={search.isError} onChoose={choose} />
        </Popover.Content>
      </Popover.Root>
    </Command>
  );
}
