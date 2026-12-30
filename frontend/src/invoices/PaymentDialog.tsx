import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Field } from "../components/Field";
import { FormDialog } from "../components/FormDialog";
import { MoneyInput } from "../components/MoneyInput";
import { parsePrice, price, priceText } from "../lib/money";
import { useNotify } from "../lib/notify";
import { showSaveError } from "../lib/saveErrors";
import { useToday } from "../lib/useToday";
import { useRecordPayment, type InvoiceDetail, type Method } from "./queries";

export const METHOD_NAMES: Record<Method, string> = {
  bank_transfer: "Bank transfer",
  card: "Card",
  check: "Check",
  cash: "Cash",
  other: "Other",
};
const METHODS = Object.keys(METHOD_NAMES) as Method[];
const MAX_REFERENCE = 200;

const DATE_BLANK = "Enter a date";
const DATE_FUTURE = "A payment can't be dated in the future";
const AMOUNT_MESSAGE = "Enter an amount in dollars and cents, such as 49.50";
const AMOUNT_ZERO = "Enter an amount above $0.00";

/** What's wrong with a typed amount, if anything: it's more than nothing, and no more than what's still owed (IN16). */
function amountProblem(text: string, balance: number): string | undefined {
  const cents = parsePrice(text);
  if (cents === null) return AMOUNT_MESSAGE;
  if (cents === 0) return AMOUNT_ZERO;
  return cents > balance ? `That's more than the ${price(balance)} still owed` : undefined;
}

// The boxes are called what the API calls its fields, so its messages land beside them. The amount box
// holds what was typed, which becomes whole cents on sending. The backend checks the same rules, inside
// the save, so two payments recorded at the same moment can't add up to more than is owed.
function schemaFor(balance: number, today: string) {
  return z
    .object({
      paid_on: z.string(),
      amount_cents: z.string(),
      method: z.enum(METHODS),
      reference: z.string().trim().max(MAX_REFERENCE, `Keep the reference to ${MAX_REFERENCE} characters or fewer`),
    })
    .superRefine(({ paid_on, amount_cents }, context) => {
      // Plain dates sort as text. A date in the future would count money that hasn't arrived.
      const date = paid_on === "" ? DATE_BLANK : paid_on > today ? DATE_FUTURE : undefined;
      if (date) context.addIssue({ code: "custom", path: ["paid_on"], message: date });
      const amount = amountProblem(amount_cents, balance);
      if (amount) context.addIssue({ code: "custom", path: ["amount_cents"], message: amount });
    });
}

type Values = z.infer<ReturnType<typeof schemaFor>>;

/** Record payment, on an issued invoice with a balance: it starts as today, the whole balance, by bank transfer (IN16). */
export function PaymentDialog({ invoice, onClose }: { invoice: InvoiceDetail; onClose: () => void }) {
  const today = useToday();
  const balance = invoice.balance_cents ?? 0;
  const record = useRecordPayment(invoice.id);
  const notify = useNotify();
  const {
    register,
    handleSubmit,
    setError,
    getValues,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schemaFor(balance, today)),
    defaultValues: { paid_on: today, amount_cents: priceText(balance), method: "bank_transfer", reference: "" },
  });

  async function submit(values: Values) {
    try {
      await record.mutateAsync({
        paid_on: values.paid_on,
        amount_cents: parsePrice(values.amount_cents)!,
        method: values.method,
        reference: values.reference || null,
      });
      notify.success("Payment recorded.");
      onClose();
    } catch (error) {
      showSaveError(error, { setError, getValues, notify });
    }
  }

  return (
    <FormDialog
      title="Record payment"
      submitLabel="Record payment"
      pending={record.isPending}
      onClose={onClose}
      onSubmit={handleSubmit(submit)}
    >
      <Field label="Date" htmlFor="payment-date" error={errors.paid_on?.message}>
        <input
          id="payment-date"
          type="date"
          max={today}
          className="input num"
          aria-invalid={!!errors.paid_on}
          {...register("paid_on")}
        />
      </Field>
      <Field label="Amount" htmlFor="payment-amount" error={errors.amount_cents?.message}>
        <MoneyInput id="payment-amount" aria-invalid={!!errors.amount_cents} {...register("amount_cents")} />
      </Field>
      <Field label="Method" htmlFor="payment-method" error={errors.method?.message}>
        <select id="payment-method" className="input" {...register("method")}>
          {METHODS.map((method) => (
            <option key={method} value={method}>
              {METHOD_NAMES[method]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Reference" htmlFor="payment-reference" error={errors.reference?.message}>
        <input id="payment-reference" className="input" aria-invalid={!!errors.reference} {...register("reference")} />
      </Field>
    </FormDialog>
  );
}
