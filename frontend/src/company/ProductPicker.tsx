import { Command } from "cmdk";
import { Plus } from "lucide-react";
import { Popover } from "radix-ui";
import { useId, useMemo, useState } from "react";

import { price } from "../lib/money";

/** As many products as the list shows at once. Typing narrows it to the rest. */
const LISTED = 50;

type Priced = { id: number; name: string; unit_price_cents: number; active: boolean };

type Props<Product extends Priced> = {
  /** What the button says, and what the list is called for a screen reader. */
  label: string;
  /** In the order to list them. */
  products: Product[];
  onPick: (product: Product) => void;
  /** What the list says when it has nothing to show. */
  empty?: string;
  /** Which edge of the button the list lines up with. */
  align: "start" | "end";
  /** The list's width, as a class. */
  width: string;
  /** A name too long for its row runs onto another line, or else is cut short. */
  wrapNames?: boolean;
};

/**
 * The button that adds a line to a quote or an invoice: a searchable list of the active products,
 * each with its unit price. Archived products aren't listed, and the backend refuses one too
 * (QT7, IN7). Picking one hands it over, for the form to add a line from.
 */
export function ProductPicker<Product extends Priced>({
  label,
  products,
  onPick,
  empty = "No products match.",
  align,
  width,
  wrapNames = false,
}: Props<Product>) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const popupId = useId();

  const matches = useMemo(() => {
    const wanted = search.trim().toLowerCase();
    return products.filter((product) => product.active && product.name.toLowerCase().includes(wanted)).slice(0, LISTED);
  }, [products, search]);

  function pick(product: Product) {
    setOpen(false);
    setSearch("");
    onPick(product);
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="btn btn-secondary self-start"
          aria-expanded={open}
          aria-controls={open ? popupId : undefined}
        >
          <Plus size={15} aria-hidden="true" />
          {label}
        </button>
      </Popover.Trigger>
      <Popover.Content
        id={popupId}
        align={align}
        sideOffset={4}
        className={`z-50 ${width} rounded-card bg-raised p-1.5 shadow-(--shadow-popover)`}
      >
        <Command shouldFilter={false} label={label}>
          <Command.Input value={search} onValueChange={setSearch} placeholder="Search products" className="input h-9" />
          <Command.List className="mt-1 max-h-[260px] overflow-y-auto">
            {matches.map((product) => (
              <Command.Item
                key={product.id}
                value={String(product.id)}
                onSelect={() => pick(product)}
                className={`flex cursor-pointer ${wrapNames ? "items-baseline" : "items-center"} justify-between gap-3 rounded-md px-2.5 py-1.5 data-[selected=true]:bg-page`}
              >
                <span className={`min-w-0 ${wrapNames ? "break-words" : "truncate"}`}>{product.name}</span>
                <span className="num flex-none text-[13px] text-muted">{price(product.unit_price_cents)}</span>
              </Command.Item>
            ))}
            {matches.length === 0 && <p className="px-2.5 py-1.5 text-[13px] text-muted">{empty}</p>}
          </Command.List>
        </Command>
      </Popover.Content>
    </Popover.Root>
  );
}
