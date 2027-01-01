import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Info } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ComponentType,
  type FormEvent,
  type HTMLAttributes,
} from "react";
import { FormProvider, useForm, useFormContext, useWatch } from "react-hook-form";

import { Field, messageId } from "../components/Field";
import { LoadFailed } from "../components/LoadFailed";
import { MoneyInput } from "../components/MoneyInput";
import { PageHeader } from "../components/PageHeader";
import { SidePanel, WhoAndWhen } from "../components/RecordLayout";
import { useNotify } from "../lib/notify";
import { showSaveError } from "../lib/saveErrors";
import { useRecheck } from "../lib/useRecheck";
import {
  DESIGNS,
  accentColorProblem,
  logoFileProblem,
  settingsSchema,
  toForm,
  toRequest,
  useCompanySettings,
  useLogo,
  useNewestSettings,
  useSaveSettings,
  type CompanySettings,
  type Design,
  type SettingsValues,
} from "./settings";

const PREFIX_HINT = "Up to 10 letters, digits and hyphens.";
const LOGO_HINT = "PNG or JPEG, up to 1 MB.";
const CASH_HINT_ID = "settings-cash-hint";

/**
 * The sample invoice drawn beside the Documents panel's choices, in the look as chosen, before anything
 * is saved (B21). App.tsx hands it over, because company/ imports no other area.
 */
export type LookPreview = ComponentType<{ design: Design; accentColor: string; logo: string | null }>;

/** The Company settings page (B2). It shows the form only once the settings are read, so blanks can't be saved over them (B11). */
export function SettingsPage({ preview }: { preview?: LookPreview }) {
  const settings = useCompanySettings();
  const shown = settings.data;
  return (
    <>
      <PageHeader title="Company settings" />
      {shown?.updated_by && (
        <div className="-mt-1.5 px-6 pb-2 text-[13px] leading-[18px] text-muted">
          <WhoAndWhen action="Last changed" person={shown.updated_by} at={shown.updated_at} />
        </div>
      )}
      {shown ? (
        <>
          <LoadFailed onPage keeping error={settings.error} onRetry={() => settings.refetch()} />
          <SettingsForm settings={shown} preview={preview} />
        </>
      ) : (
        <LoadFailed onPage error={settings.error} onRetry={() => settings.refetch()} />
      )}
    </>
  );
}

function SettingsForm({ settings, preview }: { settings: CompanySettings; preview?: LookPreview }) {
  const save = useSaveSettings();
  const newest = useNewestSettings();
  const notify = useNotify();
  const form = useForm<SettingsValues>({ resolver: zodResolver(settingsSchema), defaultValues: toForm(settings) });
  const { isDirty, isSubmitting, defaultValues } = form.formState;
  const { reset } = form;
  // A save in the page takes a moment to disable the button, which a quick second press can beat.
  const saving = useRef(false);

  // A teammate's newer save fills the form only if nothing has been typed since it was filled (B10).
  // It's filled from the newest settings there are, not from the ones handed to it here. When the
  // form's own save comes back, it's filled from the reply and so has nothing typed, a moment before
  // the page is told of that reply. Until then `settings` is still what it was before the save, and
  // would go back in the boxes (B8).
  //
  // While a save is on its way it isn't filled at all. A change typed back to what it was leaves the
  // form looking as if nothing had been typed, and the save's reply would fill it with what was sent.
  useEffect(() => {
    if (isDirty || isSubmitting) return;
    const filled = toForm(newest() ?? settings);
    // Only when they really differ, because filling it takes away the messages of a refused save.
    if (JSON.stringify(defaultValues) !== JSON.stringify(filled)) reset(filled);
  }, [settings, isDirty, isSubmitting, defaultValues, reset, newest]);

  async function submit(values: SettingsValues) {
    // The boxes as they're sent, to tell what's typed while the save is on its way.
    const sent = form.getValues();
    try {
      const saved = await save.mutateAsync(toRequest(values));
      const typed = form.getValues();
      reset(toForm(saved));
      // What was typed meanwhile stays, still to be saved, so a teammate's save can't replace it either (B8, B10).
      const keep = form.setValue as <Field extends keyof SettingsValues>(
        field: Field,
        value: SettingsValues[Field],
        how: { shouldDirty: boolean },
      ) => void;
      for (const field of Object.keys(typed) as (keyof SettingsValues)[]) {
        if (typed[field] !== sent[field]) keep(field, typed[field], { shouldDirty: true });
      }
      notify.success("Settings saved.");
    } catch (error) {
      showSaveError(error, { setError: form.setError, getValues: form.getValues, notify });
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    saving.current = true;
    try {
      await form.handleSubmit(submit)(event);
    } finally {
      saving.current = false;
    }
  }

  return (
    <FormProvider {...form}>
      <form noValidate onSubmit={onSubmit} className="px-5 pb-3">
        <div className="grid grid-cols-2 items-start gap-3">
          <div className="flex min-w-0 flex-col gap-3">
            <SidePanel title="Company">
              <div className="flex flex-col gap-2.5">
                {settings.company_name === null && (
                  <p className="flex items-center gap-2">
                    <Info size={16} aria-hidden="true" className="flex-none text-cerulean" />
                    No company name yet. Enter one below.
                  </p>
                )}
                <Box field="company_name" label="Company name" />
                <AddressBox />
                <Box field="email" label="Email" />
                <Box field="phone" label="Phone" />
              </div>
            </SidePanel>
            <CashPanel />
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            <SidePanel title="Tax">
              <div className="flex flex-col gap-2.5">
                <Box field="tax_label" label="Tax label" />
                <Box field="tax_rate" label="Tax rate" after="%" inputMode="decimal" />
              </div>
            </SidePanel>
            <SidePanel title="Quotes and invoices">
              <div className="flex flex-col gap-2.5">
                <Box field="payment_terms_days" label="Payment terms" after="days" inputMode="numeric" />
                <Box field="quote_prefix" label="Quote prefix" hint={PREFIX_HINT} rechecks="invoice_prefix" />
                <Box field="invoice_prefix" label="Invoice prefix" hint={PREFIX_HINT} />
              </div>
            </SidePanel>
          </div>
        </div>
        <div className="mt-3">
          <DocumentsPanel saved={settings} preview={preview} />
        </div>
        <button type="submit" className="btn btn-primary mt-3" disabled={save.isPending}>
          Save settings
        </button>
      </form>
    </FormProvider>
  );
}

function boxId(field: keyof SettingsValues) {
  return `settings-${field.replaceAll("_", "-")}`;
}

type BoxProps = {
  field: keyof SettingsValues;
  label: string;
  hint?: string;
  /** What the number is in, shown after the box, such as days. */
  after?: string;
  inputMode?: HTMLAttributes<HTMLInputElement>["inputMode"];
  /** The box whose message may be about this one too. */
  rechecks?: keyof SettingsValues;
};

/** A one-line box. Enter in it saves the form. */
function Box({ field, label, hint, after, inputMode, rechecks }: BoxProps) {
  const form = useFormContext<SettingsValues>();
  const recheck = useRecheck(form);
  const { register } = form;
  const { errors } = form.formState;
  const id = boxId(field);
  const error = errors[field]?.message;
  const input = (
    <input
      id={id}
      // A number with its unit after it, kept short so the unit sits beside it.
      className={after ? "input w-32" : "input"}
      inputMode={inputMode}
      aria-invalid={!!error}
      aria-describedby={hint || error ? messageId(id) : undefined}
      {...register(field, { onChange: () => rechecks && recheck(rechecks) })}
    />
  );
  return (
    <Field label={label} htmlFor={id} error={error} hint={hint}>
      {after ? (
        <div className="flex items-center gap-2">
          {input}
          <span className="flex-none text-muted">{after}</span>
        </div>
      ) : (
        input
      )}
    </Field>
  );
}

/** Four lines tall, growing as more are typed. Enter starts a new line here. */
function AddressBox() {
  const {
    register,
    formState: { errors },
  } = useFormContext<SettingsValues>();
  const id = boxId("address");
  return (
    <Field label="Address" htmlFor={id} error={errors.address?.message}>
      <textarea
        id={id}
        rows={4}
        className="input min-h-[98px] field-sizing-content"
        aria-invalid={!!errors.address}
        {...register("address")}
      />
    </Field>
  );
}

/** The cash the balance line starts from: an amount and its date, which go together or not at all (B22). */
function CashPanel() {
  const form = useFormContext<SettingsValues>();
  const recheck = useRecheck(form);
  const { register } = form;
  const { errors } = form.formState;

  /** What either box needs. The hint is about the two together, so it stays while one has a message. */
  function box(field: "opening_balance_cents" | "opening_balance_on") {
    const id = boxId(field);
    const other = field === "opening_balance_cents" ? "opening_balance_on" : "opening_balance_cents";
    const wrong = errors[field] !== undefined;
    return {
      id,
      "aria-invalid": wrong,
      "aria-describedby": wrong ? `${messageId(id)} ${CASH_HINT_ID}` : CASH_HINT_ID,
      ...register(field, { onChange: () => recheck(other) }),
    };
  }

  return (
    <SidePanel title="Cash">
      <div className="grid grid-cols-2 items-start gap-3">
        <Field
          label="Opening balance"
          htmlFor={boxId("opening_balance_cents")}
          error={errors.opening_balance_cents?.message}
        >
          <MoneyInput {...box("opening_balance_cents")} />
        </Field>
        <Field label="Balance date" htmlFor={boxId("opening_balance_on")} error={errors.opening_balance_on?.message}>
          <input type="date" className="input num" {...box("opening_balance_on")} />
        </Field>
      </div>
      <p id={CASH_HINT_ID} className="mt-1 text-[13px] leading-[18px] text-muted">
        The cash in your bank at the start of that day.
      </p>
    </SidePanel>
  );
}

/** The last accent color that passed its checks, so a refused one leaves the picker and the preview as they were (B21). */
function useAccepted(typed: string, saved: string) {
  const [accepted, setAccepted] = useState(saved);
  const color = typed.trim().toUpperCase();
  if (color !== accepted && accentColorProblem(color) === undefined) setAccepted(color);
  return accepted;
}

/**
 * How the company's quotes and invoices look: a design, an accent color and a logo, with a sample invoice
 * beside them that follows each choice. Nothing changes until Save settings (B18).
 */
function DocumentsPanel({ saved, preview: Preview }: { saved: CompanySettings; preview?: LookPreview }) {
  const { control } = useFormContext<SettingsValues>();
  const [design, typedColor, logo] = useWatch({ control, name: ["design", "accent_color", "logo"] });
  const accepted = useAccepted(typedColor, saved.accent_color);
  const savedLogo = useLogo(saved.logo);
  const shownLogo = logo === "keep" ? savedLogo : logo === "remove" ? null : logo.address;
  const hasLogo = logo === "keep" ? saved.logo !== null : logo !== "remove";

  return (
    <SidePanel title="Documents">
      <div className={Preview ? "grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] items-start gap-6" : "max-w-[440px]"}>
        <div className="flex min-w-0 flex-col gap-4">
          <DesignChoice chosen={design} />
          <AccentColor accepted={accepted} />
          <LogoChoice shown={shownLogo} hasLogo={hasLogo} />
        </div>
        {Preview && (
          <div className="min-w-0 rounded-card bg-page p-5">
            <Preview design={design} accentColor={accepted} logo={shownLogo} />
          </div>
        )}
      </div>
    </SidePanel>
  );
}

/** Three designs to pick one of. The chosen one has a ring and a check mark in ink, which stand out in both modes. */
function DesignChoice({ chosen }: { chosen: Design }) {
  const { register } = useFormContext<SettingsValues>();
  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5">
      <legend className="mb-1 text-[13px] leading-[18px] font-semibold">Design</legend>
      {DESIGNS.map(({ key, name, look }) => (
        <label
          key={key}
          className={`flex cursor-pointer items-center gap-3 rounded-control bg-page px-3 py-2 has-focus-visible:outline-2 has-focus-visible:outline-focus ${chosen === key ? "ring-2 ring-ink ring-inset" : ""}`}
        >
          <input type="radio" value={key} className="sr-only" {...register("design")} />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{name}</span>
            <span className="block text-[13px] leading-[18px] text-muted">{look}</span>
          </span>
          {chosen === key && <Check size={18} aria-hidden="true" className="flex-none" />}
        </label>
      ))}
    </fieldset>
  );
}

/** The browser's own color box beside the hex code, so a color can be picked or typed. Either is checked at once (B19). */
function AccentColor({ accepted }: { accepted: string }) {
  const {
    register,
    setValue,
    trigger,
    formState: { errors },
  } = useFormContext<SettingsValues>();
  const id = boxId("accent_color");
  const error = errors.accent_color?.message;
  const check = () => void trigger("accent_color");

  return (
    <Field label="Accent color" htmlFor={id} error={error}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label="Pick an accent color"
          className="h-[38px] w-12 flex-none cursor-pointer rounded-control bg-page p-1"
          value={accepted.toLowerCase()}
          onChange={(event) => {
            setValue("accent_color", event.target.value.toUpperCase(), { shouldDirty: true });
            check();
          }}
        />
        <input
          id={id}
          className="input num w-32"
          spellCheck={false}
          aria-invalid={!!error}
          aria-describedby={error ? messageId(id) : undefined}
          {...register("accent_color", { onChange: check })}
        />
      </div>
    </Field>
  );
}

/**
 * The logo as it stands, on a white tile as it will sit on white paper, with Choose file and Remove logo.
 * A chosen file is checked, read and kept with the form, and saved with the rest by Save settings (B20).
 */
function LogoChoice({ shown, hasLogo }: { shown: string | null; hasLogo: boolean }) {
  const {
    setValue,
    setError,
    clearErrors,
    formState: { errors },
  } = useFormContext<SettingsValues>();
  const id = boxId("logo");
  const error = errors.logo?.message;

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Emptied, so choosing the same file again still counts as a choice.
    event.target.value = "";
    if (!file) return;
    const problem = logoFileProblem(file);
    if (problem) {
      setError("logo", { type: "file", message: problem });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      clearErrors("logo");
      setValue("logo", { name: file.name, address: String(reader.result) }, { shouldDirty: true });
    };
    reader.readAsDataURL(file);
  }

  function remove() {
    clearErrors("logo");
    setValue("logo", "remove", { shouldDirty: true });
  }

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-[13px] leading-[18px] font-semibold">Logo</span>
      <div className="flex items-center gap-3">
        <div className="grid h-16 w-44 flex-none place-items-center rounded-control bg-white p-2">
          {shown ? (
            <img src={shown} alt="The logo" className="max-h-full max-w-full object-contain" />
          ) : (
            !hasLogo && <span className="text-[13px] leading-[18px] text-midnight">No logo</span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="btn btn-secondary cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-focus">
            Choose file
            <input
              type="file"
              accept="image/png,image/jpeg"
              className="sr-only"
              aria-describedby={messageId(id)}
              onChange={choose}
            />
          </label>
          {hasLogo && (
            <button type="button" className="btn btn-secondary" onClick={remove}>
              Remove logo
            </button>
          )}
        </div>
      </div>
      {error ? (
        <p id={messageId(id)} role="alert" className="text-[13px] leading-[18px] text-raspberry-text">
          {error}
        </p>
      ) : (
        <p id={messageId(id)} className="text-[13px] leading-[18px] text-muted">
          {LOGO_HINT}
        </p>
      )}
    </div>
  );
}
