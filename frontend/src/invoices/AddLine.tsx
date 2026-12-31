import { Command } from "cmdk";
import { Plus } from "lucide-react";
import { Popover } from "radix-ui";
import { useId, useMemo, useState } from "react";

import { price } from "../lib/money";
import type { Product } from "../products/queries";

const VISIBLE = 50;

/**
 * Add line: a searchable list of the active products, each with its unit price (IN7). Archived
 * products aren't offered. Picking one hands it over, for the form to add a line from.
 */
export function AddLine({ products, onPick }: { products: Product[]; onPick: (product: Product) => void }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const popupId = useId();

  const matches = useMemo(() => {
    const wanted = search.trim().toLowerCase();
    const active = products.filter((product) => product.active);
    return (wanted ? active.filter((product) => product.name.toLowerCase().includes(wanted)) : active).slice(
      0,
      VISIBLE,
    );
  }, [products, search]);

  function pick(product: Product) {
    onPick(product);
    setOpen(false);
    setSearch("");
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="btn btn-secondary"
          aria-expanded={open}
          aria-controls={open ? popupId : undefined}
        >
          <Plus size={15} aria-hidden="true" />
          Add line
        </button>
      </Popover.Trigger>
      <Popover.Content
        id={popupId}
        align="end"
        sideOffset={4}
        className="z-50 w-[360px] rounded-card bg-raised p-1.5 shadow-(--shadow-popover)"
      >
        <Command shouldFilter={false} label="Add line">
          <Command.Input value={search} onValueChange={setSearch} placeholder="Search products" className="input h-9" />
          <Command.List className="mt-1 max-h-[260px] overflow-y-auto">
            {matches.map((product) => (
              <Command.Item
                key={product.id}
                value={String(product.id)}
                onSelect={() => pick(product)}
                className="flex cursor-pointer items-baseline justify-between gap-3 rounded-md px-2.5 py-1.5 data-[selected=true]:bg-page"
              >
                {/* A long name runs onto another line: cut short, two products could look the same. */}
                <span className="min-w-0 break-words">{product.name}</span>
                <span className="num flex-none text-[13px] text-muted">{price(product.unit_price_cents)}</span>
              </Command.Item>
            ))}
            {matches.length === 0 && <p className="px-2.5 py-1.5 text-[13px] text-muted">No products match.</p>}
          </Command.List>
        </Command>
      </Popover.Content>
    </Popover.Root>
  );
}
