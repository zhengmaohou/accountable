import { zodResolver } from "@hookform/resolvers/zod";
import { Command } from "cmdk";
import { isValid, parseISO } from "date-fns";
import { Plus, X } from "lucide-react";
import { Popover } from "radix-ui";
import { memo, useEffect, useId, useMemo, useState } from "react";
import { useFieldArray, useForm, useFormContext, useFormState, useWatch, type Path } from "react-hook-form";
import { z } from "zod";

import {
  MAX_SUBTOTAL_CENTS,
  QUANTITY_MESSAGE,
  SUBTOTAL_MESSAGE,
  lineAmount,
  parseQuantity,
  type Line,
} from "../company/tax";
import { Field, messageId } from "../components/Field";
import { MoneyInput } from "../components/MoneyInput";
import { ApiError } from "../lib/api";
import { parsePrice, price, priceText } from "../lib/money";
import type { Notify } from "../lib/notify";
import { notes } from "../lib/validate";
import { useRecheckLines } from "../lib/useRecheck";
import { useProducts, type ProductRow } from "../products/queries";
import type { QuoteDocument, QuoteToSave } from "./queries";

const MAX_LINES = 100;
const TOO_MANY_LINES = `Keep the quote to ${MAX_LINES} lines or fewer`;
const PRICE_MESSAGE = "Enter a price in dollars and cents, such as 49.50";
const VALID_UNTIL_MESSAGE = "Choose a valid-until date";
const BEFORE_THE_QUOTES_DATE = "Choose a date on or after the quote's date";
const PLAIN_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** As many products as the list shows at once. Typing narrows it to the rest. */
const LISTED = 50;

// A line's boxes are named as the API names its fields, so the API's message for one
// lands beside it, as lines.2.quantity. Each holds what was typed, which becomes a number
// on sending. line_id is the line's id once it's saved, product_id the product it was added
// from, and name the product's name when it was added, which has no box (QT8, QT9). key is
// the line's own name in the form, which nothing else gives it: a line not yet saved has no
// id, the same product can be on two lines, and a line's place changes when one above it is
// removed. It's how a message from the backend finds its line again (F2), and is never sent.
const lineSchema = z.object({
  key: z.string(),
  line_id: z.number().nullable(),
  product_id: z.number(),
  name: z.string(),
  description: notes("description"),
  quantity: z.string().refine((typed) => parseQuantity(typed) !== null, QUANTITY_MESSAGE),
  unit_price_cents: z.string().refine((typed) => parsePrice(typed) !== null, PRICE_MESSAGE),
});

type LineValues = z.infer<typeof lineSchema>;

/** A plain date as a date box holds one, such as 2026-12-05, and a real day. */
export function isPlainDate(day: string): boolean {
  return PLAIN_DATE.test(day) && isValid(parseISO(day));
}

/** The line as numbers, with nothing for a box that can't be read yet. */
export function typedLine(line: Pick<LineValues, "quantity" | "unit_price_cents">): Line {
  return { quantity: parseQuantity(line.quantity) ?? 0, unit_price_cents: parsePrice(line.unit_price_cents) ?? 0 };
}

/** The message about the lines as a whole when they come to too much (QT10). Too many lines has its own. */
function subtotalProblem({ lines }: { lines: Pick<LineValues, "quantity" | "unit_price_cents">[] }) {
  const subtotal = lines.reduce((sum, line) => sum + lineAmount(typedLine(line)), 0);
  return lines.length <= MAX_LINES && subtotal > MAX_SUBTOTAL_CENTS ? SUBTOTAL_MESSAGE : undefined;
}

/** The form's checks, which the backend makes too (QT5, QT9, QT10). The quote's date is the earliest it can hold until. */
export function quoteSchema(quoteDate: string) {
  return z
    .object({
      valid_until: z
        .string()
        .refine(isPlainDate, VALID_UNTIL_MESSAGE)
        .refine((day) => !isPlainDate(day) || day >= quoteDate, BEFORE_THE_QUOTES_DATE),
      lines: z.array(lineSchema).max(MAX_LINES, TOO_MANY_LINES),
    })
    .superRefine((values, context) => {
      const message = subtotalProblem(values);
      if (message) context.addIssue({ code: "custom", path: ["lines"], message });
    });
}

export type QuoteValues = z.infer<ReturnType<typeof quoteSchema>>;

export function toForm(quote: Pick<QuoteDocument, "valid_until" | "lines">): QuoteValues {
  return {
    valid_until: quote.valid_until,
    lines: quote.lines.map((line) => ({
      key: `saved-${line.id}`,
      line_id: line.id,
      product_id: line.product_id,
      name: line.name,
      description: line.description ?? "",
      quantity: String(line.quantity),
      unit_price_cents: priceText(line.unit_price_cents),
    })),
  };
}

/**
 * A new line goes by its product. A saved one goes by its id, with its product beside it:
 * if a teammate has removed the line since the form was filled, the save puts it back as a
 * new line of that product, so the last save wins (QT15). Its name and amount are never
 * sent (QT9, QT11).
 */
export function toRequest(values: QuoteValues): QuoteToSave {
  return {
    valid_until: values.valid_until,
    lines: values.lines.map((line) => ({
      ...(line.line_id === null ? {} : { id: line.line_id }),
      product_id: line.product_id,
      description: line.description.trim() || null,
      ...typedLine(line),
    })),
  };
}

/**
 * A draft's form. It takes a newer reply, such as a teammate's save, only while nothing has
 * been typed since it was filled or last saved, so typing is never overwritten (QT15).
 *
 * While a save of its own is on its way it takes none. A change typed back to what it was
 * leaves the form looking as if nothing had been typed, and the save's reply would fill it
 * with what was sent. The page puts what was typed meanwhile over the reply once the save is done.
 */
export function useQuoteForm(quote: Pick<QuoteDocument, "quote_date" | "valid_until" | "lines">) {
  const resolver = useMemo(() => zodResolver(quoteSchema(quote.quote_date)), [quote.quote_date]);
  const filled = useMemo(() => toForm(quote), [quote]);
  const form = useForm<QuoteValues>({ resolver, defaultValues: filled });
  const { isDirty, isSubmitting, defaultValues } = form.formState;

  useEffect(() => {
    if (isDirty || isSubmitting) return;
    // Only when the reply really differs: refilling redraws the lines, so a refresh that
    // brought nothing new mustn't.
    if (JSON.stringify(defaultValues) !== JSON.stringify(filled)) refill(form, filled);
  }, [form, filled, isDirty, isSubmitting, defaultValues]);

  return form;
}

type Refillable = {
  reset: (values: QuoteValues) => void;
  setFocus: (name: Path<QuoteValues>) => void;
};

/** Fills the form afresh, as after a save. Its lines are redrawn, so the box that had focus is found again by its name. */
export function refill(form: Refillable, values: QuoteValues) {
  const focused = document.activeElement?.getAttribute("name");
  form.reset(values);
  if (focused) setTimeout(() => form.setFocus(focused as Path<QuoteValues>));
}

type ErrorsGoTo = {
  setError: (field: Path<QuoteValues> | "root.lines", error: { type: string; message: string }) => void;
  getValues: () => QuoteValues;
};

const IN_A_LINE = /^lines\.(\d+)\.(id|product_id|description|quantity|unit_price_cents)$/;

/**
 * Puts the backend's messages beside their boxes, a line's beside that line's (F2), and
 * shows anything else as a message, such as why a quote that was sent meanwhile can't be changed.
 *
 * The backend names a line by its place in what was sent, and the form can change while the
 * save is on its way. So a line's message goes to that line wherever it is by now, found by
 * its key. If the line has been removed since, the message is shown with the line's name,
 * and never under the line that took its place.
 */
export function showQuoteSaveError(
  error: unknown,
  { setError, getValues }: ErrorsGoTo,
  notify: Notify,
  sent: QuoteValues,
) {
  if (!(error instanceof ApiError && error.kind === "fields")) {
    notify.error(error instanceof Error ? error.message : "Something went wrong.");
    return;
  }
  const keysNow = getValues().lines.map((line) => line.key);
  for (const [field, message] of Object.entries(error.fields)) {
    const inLine = IN_A_LINE.exec(field);
    if (field === "valid_until") setError("valid_until", { type: "server", message });
    // About the lines as a whole, such as too many, so it has no box of its own.
    else if (field === "lines") setError("root.lines", { type: "server", message });
    else if (inLine) {
      const sentLine = sent.lines.at(Number(inLine[1]));
      const place = sentLine ? keysNow.indexOf(sentLine.key) : -1;
      // A line that can't be on the quote, by its id or its product, says so under its name.
      const box = inLine[2] === "id" ? "product_id" : inLine[2];
      if (place >= 0) setError(`lines.${place}.${box}` as Path<QuoteValues>, { type: "server", message });
      else notify.error(sentLine ? `${sentLine.name}: ${message}` : message);
    } else notify.error(message);
  }
}

let linesAdded = 0;

/** A key for a line just added to the form, which no other line has had. */
function newLineKey(): string {
  linesAdded += 1;
  return `added-${linesAdded}`;
}

function Complaint({ id, children }: { id?: string; children: string }) {
  return (
    <p id={id} role="alert" className="text-[13px] leading-[18px] text-raspberry-text">
      {children}
    </p>
  );
}

/** The valid-until date, then each line in the order it was added, then Add product. Inside a FormProvider. */
export function QuoteForm() {
  const form = useFormContext<QuoteValues>();
  const { register, control } = form;
  const recheck = useRecheckLines(form, subtotalProblem);
  const { fields, append, remove } = useFieldArray({ control, name: "lines" });
  const { errors } = useFormState({ control });
  // The form's own check on the lines as a whole, or the backend's.
  const linesError = errors.lines?.root?.message ?? errors.lines?.message ?? errors.root?.lines?.message;

  function add(product: ProductRow) {
    append({
      key: newLineKey(),
      line_id: null,
      product_id: product.id,
      name: product.name,
      description: product.description ?? "",
      quantity: "1",
      unit_price_cents: priceText(product.unit_price_cents),
    });
  }

  return (
    <div className="flex flex-col gap-3.5">
      <Field label="Valid until" htmlFor="quote-valid-until" error={errors.valid_until?.message}>
        <input
          id="quote-valid-until"
          type="date"
          className="input num w-44"
          aria-invalid={!!errors.valid_until}
          aria-describedby={errors.valid_until ? messageId("quote-valid-until") : undefined}
          {...register("valid_until")}
        />
      </Field>
      <h2>Lines</h2>
      {fields.map((field, index) => (
        <LineFields key={field.id} index={index} recheck={recheck} onRemove={remove} />
      ))}
      {linesError && <Complaint>{linesError}</Complaint>}
      <AddProduct onAdd={add} />
    </div>
  );
}

/** What a box says about itself to a screen reader while it has a complaint under it. */
function complainedOf(message: string | undefined, complaintId: string) {
  return { "aria-invalid": message !== undefined, "aria-describedby": message ? complaintId : undefined };
}

type LineFieldsProps = {
  index: number;
  recheck: () => void;
  onRemove: (index: number) => void;
};

/**
 * One line's boxes. It watches only its own, so typing in a 100-line quote redraws one line (Q1).
 * Lines are separated by space, not lines.
 */
const LineFields = memo(function LineFields({ index, recheck, onRemove }: LineFieldsProps) {
  const { register, control } = useFormContext<QuoteValues>();
  const { errors } = useFormState({ control, name: `lines.${index}` });
  const [name, quantity, unitPrice] = useWatch({
    control,
    name: [`lines.${index}.name`, `lines.${index}.quantity`, `lines.${index}.unit_price_cents`],
  });
  const wrong = errors.lines?.[index] ?? {};
  const id = (box: string) => `quote-line-${index}-${box}`;
  const description = wrong.description?.message;
  const amount = lineAmount(typedLine({ quantity, unit_price_cents: unitPrice }));
  // The quantity and the price make the subtotal, so either can put right a message about it (QT10).
  const counted = (box: "quantity" | "unit_price_cents") => register(`lines.${index}.${box}`, { onChange: recheck });

  return (
    <div role="group" aria-label={`Line ${index + 1}: ${name}`} className="flex flex-col gap-1.5">
      <p className="font-semibold break-words">{name}</p>
      {/* A line that can't be on the quote, such as one whose product was archived before it was saved. */}
      {wrong.product_id?.message && <Complaint>{wrong.product_id.message}</Complaint>}
      <textarea
        aria-label="Description"
        rows={2}
        className="input min-h-[58px] field-sizing-content"
        {...complainedOf(description, id("description-message"))}
        {...register(`lines.${index}.description`)}
      />
      {description && <Complaint id={id("description-message")}>{description}</Complaint>}
      <div className="flex items-start gap-2.5">
        <div className="w-[104px] flex-none">
          <Field label="Quantity" htmlFor={id("quantity")} error={wrong.quantity?.message}>
            <input
              id={id("quantity")}
              inputMode="numeric"
              className="input num"
              {...complainedOf(wrong.quantity?.message, messageId(id("quantity")))}
              {...counted("quantity")}
            />
          </Field>
        </div>
        <div className="w-[150px] flex-none">
          <Field label="Unit price" htmlFor={id("unit-price")} error={wrong.unit_price_cents?.message}>
            <MoneyInput
              id={id("unit-price")}
              {...complainedOf(wrong.unit_price_cents?.message, messageId(id("unit-price")))}
              {...counted("unit_price_cents")}
            />
          </Field>
        </div>
        <p className="num mt-[22px] ml-auto min-w-0 truncate pt-[9px] text-right">{price(amount)}</p>
        <button
          type="button"
          className="icon-btn mt-[25px] flex-none hover:bg-page"
          aria-label={`Remove ${name}`}
          onClick={() => onRemove(index)}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
});

/**
 * A searchable list of the active products, each with its unit price. The one chosen is
 * added as a line. Archived products aren't listed, and the backend refuses one too (QT7).
 */
function AddProduct({ onAdd }: { onAdd: (product: ProductRow) => void }) {
  const products = useProducts();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const popupId = useId();

  const active = useMemo(
    () =>
      (products.data ?? [])
        .filter((product) => product.active)
        .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base", numeric: true })),
    [products.data],
  );
  const matches = useMemo(() => {
    const wanted = search.trim().toLowerCase();
    const found = wanted ? active.filter((product) => product.name.toLowerCase().includes(wanted)) : active;
    return found.slice(0, LISTED);
  }, [active, search]);

  function choose(product: ProductRow) {
    setOpen(false);
    setSearch("");
    onAdd(product);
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
          Add product
        </button>
      </Popover.Trigger>
      <Popover.Content
        id={popupId}
        align="start"
        sideOffset={4}
        className="z-50 w-[420px] rounded-card bg-raised p-1.5 shadow-(--shadow-popover)"
      >
        <Command shouldFilter={false} label="Add product">
          <Command.Input value={search} onValueChange={setSearch} placeholder="Search products" className="input h-9" />
          <Command.List className="mt-1 max-h-[260px] overflow-y-auto">
            {matches.map((product) => (
              <Command.Item
                key={product.id}
                value={String(product.id)}
                onSelect={() => choose(product)}
                className="flex cursor-pointer items-center justify-between gap-3 rounded-md px-2.5 py-1.5 data-[selected=true]:bg-page"
              >
                <span className="min-w-0 truncate">{product.name}</span>
                <span className="num flex-none text-[13px] text-muted">{price(product.unit_price_cents)}</span>
              </Command.Item>
            ))}
            {matches.length === 0 && (
              <p className="px-2.5 py-1.5 text-[13px] text-muted">
                {products.error ? "Couldn't load the products." : products.data ? "No products match." : "Loading…"}
              </p>
            )}
          </Command.List>
        </Command>
      </Popover.Content>
    </Popover.Root>
  );
}
