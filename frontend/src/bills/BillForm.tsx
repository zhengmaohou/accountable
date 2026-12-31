import { zodResolver } from "@hookform/resolvers/zod";
import { useState, type ComponentType } from "react";
import { Controller, useForm, useWatch, type Control } from "react-hook-form";
import { z } from "zod";

import { Field } from "../components/Field";
import { FormDialog } from "../components/FormDialog";
import { MoneyInput } from "../components/MoneyInput";
import { RecordPicker } from "../components/RecordPicker";
import { useOrganizations, type Organization, type OrganizationRow } from "../crm/queries";
import { todayIso } from "../lib/dates";
import { price, priceText } from "../lib/money";
import { useNotify } from "../lib/notify";
import { showSaveError } from "../lib/saveErrors";
import { useCloseIfUnreadable } from "../lib/useCloseIfUnreadable";
import { useRecheck } from "../lib/useRecheck";
import { link, notes, text } from "../lib/validate";
import { CATEGORIES, dueDateFor, readCents } from "./bills";
import { useSaveBill, type Bill, type Category } from "./queries";

/**
 * The CRM's form for adding an organization, which the supplier picker opens when nothing
 * matches (F3). App.tsx hands it over, because this area can't import the CRM's forms.
 */
export type AddSupplierForm = ComponentType<{
  defaultName?: string;
  onClose: () => void;
  onSaved?: (saved: Organization) => void;
}>;

const MAX_NUMBER_LENGTH = 50;

/** The Tax box in cents. Blank is no tax, which is what it saves (BL5). */
function taxCents(typed: string) {
  return typed.trim() === "" ? 0 : readCents(typed);
}

/** A box of dollars and cents, which stays as typed until it's sent. what is its name in the limit's message. */
function moneyBox(read: (typed: string) => ReturnType<typeof readCents>, unreadable: string, what: string) {
  return z.string().superRefine((typed, context) => {
    const cents = read(typed);
    if (cents === null) context.addIssue({ code: "custom", message: unreadable });
    if (cents === "over") context.addIssue({ code: "custom", message: `Keep the ${what} to $1 billion or less` });
  });
}

// The boxes are named as the API's fields are, so the API's message for one lands beside
// it. These are the backend's rules (BL14), apart from a number that's taken, which only it can know.
function billSchema(paid: boolean) {
  return z
    .object({
      organization_id: link(false, "Choose a supplier"),
      number: text("bill number", MAX_NUMBER_LENGTH).min(1, "Enter the bill number"),
      bill_date: z.string().min(1, "Enter the bill date"),
      due_date: z.string().min(1, "Enter the due date"),
      amount_cents: moneyBox(readCents, "Enter an amount in dollars and cents, such as 49.50", "amount"),
      tax_cents: moneyBox(taxCents, "Enter the tax in dollars and cents, such as 4.95", "tax"),
      category: z.string().min(1, "Choose a category"),
      notes: notes("notes"),
      // Only a paid bill's form has this box. Any day up to today will do, even one before the bill date (BL9).
      paid_on: z
        .string()
        .refine((day) => !paid || day !== "", "Enter the date it was paid")
        .refine((day) => !paid || day <= todayIso(), "The date paid can't be in the future"),
    })
    .refine((bill) => bill.due_date >= bill.bill_date, {
      path: ["due_date"],
      message: "The due date can't be before the bill date",
    });
}

type Input = z.input<ReturnType<typeof billSchema>>;
type Output = z.output<ReturnType<typeof billSchema>>;

/** An Add form starts today, due in 30 days, with nothing else chosen but a supplier it was given. */
function startingValues(record: Bill | undefined, supplierId: number | undefined): Input {
  if (record) {
    return {
      organization_id: record.organization_id,
      number: record.number,
      bill_date: record.bill_date,
      due_date: record.due_date,
      amount_cents: priceText(record.amount_cents),
      tax_cents: priceText(record.tax_cents),
      category: record.category,
      notes: record.notes ?? "",
      paid_on: record.paid_on ?? "",
    };
  }
  const today = todayIso();
  return {
    organization_id: supplierId ?? null,
    number: "",
    bill_date: today,
    due_date: dueDateFor(today),
    amount_cents: "",
    tax_cents: "",
    category: "",
    notes: "",
    paid_on: "",
  };
}

type Props = {
  record?: Bill;
  /** The supplier an Add form starts with, such as the organization whose panel opened it. */
  supplierId?: number;
  AddSupplier: AddSupplierForm;
  onClose: () => void;
};

/** Adding and editing a bill (BL14). The supplier picker needs the organizations, and reads them once. */
export function BillForm(props: Props) {
  const organizations = useOrganizations();
  useCloseIfUnreadable([organizations], props.onClose);

  if (!organizations.data) return null;
  return <LoadedBillForm {...props} organizations={organizations.data} />;
}

/** What the amount and the tax come to, as they're typed, or nothing until both can be read. */
function Total({ control }: { control: Control<Input, unknown, Output> }) {
  const [amount, tax] = useWatch({ control, name: ["amount_cents", "tax_cents"] });
  const cents = [readCents(amount), taxCents(tax)];
  const readable = cents.every((each) => typeof each === "number");
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-[13px] leading-[18px] font-semibold">Total</span>
      <output aria-label="Total" htmlFor="bill-amount bill-tax" className="num">
        {readable ? price(Number(cents[0]) + Number(cents[1])) : ""}
      </output>
    </div>
  );
}

function LoadedBillForm({
  record,
  supplierId,
  AddSupplier,
  onClose,
  organizations,
}: Props & { organizations: OrganizationRow[] }) {
  const save = useSaveBill(record?.id);
  const notify = useNotify();
  const paid = record !== undefined && record.paid_on !== null;
  const {
    register,
    handleSubmit,
    setError,
    getValues,
    setValue,
    clearErrors,
    getFieldState,
    trigger,
    control,
    formState: { errors, isSubmitted },
  } = useForm<Input, unknown, Output>({
    resolver: zodResolver(billSchema(paid)),
    defaultValues: startingValues(record, supplierId),
  });
  const recheck = useRecheck({ control, getFieldState, trigger });
  // An Add form's due date follows its bill date until the due date is typed over. An
  // Edit form's stays as it was saved, whatever happens to the bill date (BL4).
  const [dueDateFollows, setDueDateFollows] = useState(record === undefined);
  const [addingSupplier, setAddingSupplier] = useState<string | null>(null);

  function chooseSupplier(id: number) {
    const another = id !== getValues("organization_id");
    setValue("organization_id", id);
    clearErrors("organization_id");
    // Each supplier has bill numbers of its own, so one that's taken may be free here (BL14).
    if (another && errors.number) void trigger("number");
  }

  async function submit(values: Output) {
    try {
      await save.mutateAsync({
        organization_id: values.organization_id!,
        number: values.number,
        bill_date: values.bill_date,
        due_date: values.due_date,
        amount_cents: Number(readCents(values.amount_cents)),
        tax_cents: Number(taxCents(values.tax_cents)),
        category: values.category as Category,
        notes: values.notes || null,
        ...(paid ? { paid_on: values.paid_on } : {}),
      });
      notify.success("Bill saved.");
      onClose();
    } catch (error) {
      showSaveError(error, { setError, getValues, notify });
    }
  }

  return (
    <FormDialog
      title={record ? "Edit bill" : "Add bill"}
      submitLabel="Save bill"
      pending={save.isPending}
      onClose={onClose}
      onSubmit={handleSubmit(submit)}
    >
      <Field label="Supplier" htmlFor="bill-supplier" error={errors.organization_id?.message}>
        <Controller
          control={control}
          name="organization_id"
          render={({ field }) => (
            <RecordPicker
              id="bill-supplier"
              label="Supplier"
              noun="supplier"
              value={field.value}
              options={organizations}
              placeholder="Choose a supplier"
              invalid={!!errors.organization_id}
              onChange={chooseSupplier}
              onAdd={setAddingSupplier}
            />
          )}
        />
      </Field>
      <Field label="Bill number" htmlFor="bill-number" error={errors.number?.message}>
        <input id="bill-number" className="input" aria-invalid={!!errors.number} {...register("number")} />
      </Field>
      <div className="grid grid-cols-2 gap-3.5">
        <Field label="Bill date" htmlFor="bill-date" error={errors.bill_date?.message}>
          <input
            id="bill-date"
            type="date"
            className="input num"
            aria-invalid={!!errors.bill_date}
            {...register("bill_date", {
              onChange: (event) => {
                if (dueDateFollows) {
                  setValue("due_date", dueDateFor(event.target.value), { shouldValidate: isSubmitted });
                } else {
                  recheck("due_date"); // It may have been too early for the last bill date only (BL14).
                }
              },
            })}
          />
        </Field>
        <Field label="Due date" htmlFor="bill-due-date" error={errors.due_date?.message}>
          <input
            id="bill-due-date"
            type="date"
            className="input num"
            aria-invalid={!!errors.due_date}
            {...register("due_date", { onChange: () => setDueDateFollows(false) })}
          />
        </Field>
        <Field label="Amount" htmlFor="bill-amount" error={errors.amount_cents?.message}>
          <MoneyInput id="bill-amount" aria-invalid={!!errors.amount_cents} {...register("amount_cents")} />
        </Field>
        <Field label="Tax" htmlFor="bill-tax" error={errors.tax_cents?.message}>
          <MoneyInput id="bill-tax" aria-invalid={!!errors.tax_cents} {...register("tax_cents")} />
        </Field>
      </div>
      <Total control={control} />
      <Field label="Category" htmlFor="bill-category" error={errors.category?.message}>
        <select id="bill-category" className="input" aria-invalid={!!errors.category} {...register("category")}>
          <option value="">Choose a category</option>
          {CATEGORIES.map((category) => (
            <option key={category.key} value={category.key}>
              {category.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Notes" htmlFor="bill-notes" error={errors.notes?.message}>
        <textarea id="bill-notes" rows={4} className="input" aria-invalid={!!errors.notes} {...register("notes")} />
      </Field>
      {paid && (
        <Field label="Date paid" htmlFor="bill-paid-on" error={errors.paid_on?.message}>
          <input
            id="bill-paid-on"
            type="date"
            className="input num"
            aria-invalid={!!errors.paid_on}
            {...register("paid_on")}
          />
        </Field>
      )}
      {addingSupplier !== null && (
        <AddSupplier
          defaultName={addingSupplier}
          onClose={() => setAddingSupplier(null)}
          onSaved={(saved) => chooseSupplier(saved.id)}
        />
      )}
    </FormDialog>
  );
}
