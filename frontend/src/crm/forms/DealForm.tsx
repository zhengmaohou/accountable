import { zodResolver } from "@hookform/resolvers/zod";
import { useMemo, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import { Field } from "../../components/Field";
import { FormDialog } from "../../components/FormDialog";
import { RecordPicker } from "../../components/RecordPicker";
import { STAGES, STAGE_NAMES } from "../deals";
import {
  useContacts,
  useMeta,
  useOrganizations,
  useSaveDeal,
  type ContactRow,
  type Deal,
  type Meta,
  type OrganizationRow,
  type Stage,
} from "../queries";
import { ContactForm } from "./ContactForm";
import { OrganizationForm } from "./OrganizationForm";
import {
  dealSchema,
  newDealValues,
  savedDealValues,
  type DealDefaults,
  type DealInput,
  type DealOutput,
} from "./deal-values";
import { linkPlaceholder, mayStayBlank } from "./links";
import { showSaveError } from "./server-errors";
import { useCloseIfUnreadable } from "./useCloseIfUnreadable";
import { useStageChange } from "./useStageChange";

type Props = DealDefaults & {
  record?: Deal;
  onClose: () => void;
  onSaved?: (saved: Deal) => void;
};

/** The form's starting values need these, and it only reads them once. */
export function DealForm(props: Props) {
  const meta = useMeta();
  const contacts = useContacts();
  const organizations = useOrganizations();
  useCloseIfUnreadable([meta, contacts, organizations], props.onClose);

  if (!meta.data || !contacts.data || !organizations.data) return null;
  return <LoadedDealForm {...props} meta={meta.data} contacts={contacts.data} organizations={organizations.data} />;
}

/** The chosen contact stays listed, even when it belongs to another organization. */
function contactOptions(contacts: ContactRow[], organizationId: number | null, chosenId: number | null) {
  const inOrganization = contacts.filter(
    (contact) => organizationId === null || contact.organization_id === organizationId,
  );
  const chosen = contacts.find((contact) => contact.id === chosenId);
  const listed = chosen && !inOrganization.includes(chosen) ? [...inOrganization, chosen] : inOrganization;
  return listed.map((contact) => ({ id: contact.id, name: contact.name, hint: contact.organization_name }));
}

function LoadedDealForm({
  record,
  onClose,
  onSaved,
  meta,
  contacts,
  organizations,
  ...defaults
}: Props & { meta: Meta; contacts: ContactRow[]; organizations: OrganizationRow[] }) {
  const save = useSaveDeal(record?.id);
  const [adding, setAdding] = useState<{ kind: "organization" | "contact"; name: string } | null>(null);
  const [start] = useState(() => (record ? savedDealValues(record) : newDealValues(defaults, meta, contacts)));

  const {
    register,
    handleSubmit,
    control,
    setError,
    getValues,
    setValue,
    clearErrors,
    formState: { errors },
  } = useForm<DealInput, unknown, DealOutput>({ resolver: zodResolver(dealSchema(record)), defaultValues: start });
  const changeStage = useStageChange({ getValues, setValue, clearErrors }, meta, start, record);

  const organizationId = useWatch({ control, name: "organization_id" });
  const contactId = useWatch({ control, name: "main_contact_id" });
  const pickerContacts = useMemo(
    () => contactOptions(contacts, organizationId, contactId),
    [contacts, organizationId, contactId],
  );

  function selectOrganization(id: number) {
    setValue("organization_id", id);
    clearErrors("organization_id");
  }

  function selectContact(contact: Pick<ContactRow, "id" | "organization_id">) {
    setValue("main_contact_id", contact.id);
    clearErrors("main_contact_id");
    if (getValues("organization_id") === null && contact.organization_id) selectOrganization(contact.organization_id);
  }

  function chooseContact(id: number) {
    const contact = contacts.find((item) => item.id === id);
    if (contact) selectContact(contact);
  }

  async function submit(values: DealOutput) {
    try {
      const saved = await save.mutateAsync(values);
      toast.success("Deal saved.");
      onSaved?.(saved);
      onClose();
    } catch (error) {
      showSaveError(error, { setError, getValues });
    }
  }

  return (
    <FormDialog
      title={record ? "Edit deal" : "Add deal"}
      submitLabel="Save deal"
      pending={save.isPending}
      onClose={onClose}
      onSubmit={handleSubmit(submit)}
    >
      <Field label="Name" htmlFor="deal-name" error={errors.name?.message}>
        <input id="deal-name" className="input" aria-invalid={!!errors.name} {...register("name")} />
      </Field>
      <div className="grid grid-cols-2 gap-3.5">
        <Field label="Organization" htmlFor="deal-organization" error={errors.organization_id?.message}>
          <Controller
            control={control}
            name="organization_id"
            render={({ field }) => (
              <RecordPicker
                id="deal-organization"
                label="Organization"
                noun="organization"
                value={field.value}
                options={organizations}
                placeholder={linkPlaceholder(mayStayBlank(record, "organization_id"), "Choose an organization")}
                invalid={!!errors.organization_id}
                onChange={(id) => {
                  field.onChange(id);
                  clearErrors("organization_id");
                }}
                onAdd={(name) => setAdding({ kind: "organization", name })}
              />
            )}
          />
        </Field>
        <Field label="Main contact" htmlFor="deal-contact" error={errors.main_contact_id?.message}>
          <RecordPicker
            id="deal-contact"
            label="Main contact"
            noun="contact"
            value={contactId}
            options={pickerContacts}
            placeholder={linkPlaceholder(mayStayBlank(record, "main_contact_id"), "Choose a main contact")}
            invalid={!!errors.main_contact_id}
            onChange={chooseContact}
            onAdd={(name) => setAdding({ kind: "contact", name })}
          />
        </Field>
        <Field label="Stage" htmlFor="deal-stage" error={errors.stage?.message}>
          <select
            id="deal-stage"
            className="input"
            {...register("stage", { onChange: (event) => changeStage(event.target.value as Stage) })}
          >
            {STAGES.map((stage) => (
              <option key={stage} value={stage}>
                {STAGE_NAMES[stage]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Value" htmlFor="deal-value" error={errors.value?.message}>
          <input
            id="deal-value"
            inputMode="numeric"
            className="input num"
            aria-invalid={!!errors.value}
            {...register("value")}
          />
        </Field>
        <Field label="Probability" htmlFor="deal-probability" error={errors.probability?.message}>
          <input
            id="deal-probability"
            inputMode="numeric"
            className="input num"
            aria-invalid={!!errors.probability}
            {...register("probability")}
          />
        </Field>
        <Field label="Close date" htmlFor="deal-close-date" error={errors.close_date?.message}>
          <input
            id="deal-close-date"
            type="date"
            className="input num"
            aria-invalid={!!errors.close_date}
            {...register("close_date")}
          />
        </Field>
      </div>
      {adding?.kind === "organization" && (
        <OrganizationForm
          defaultName={adding.name}
          onClose={() => setAdding(null)}
          onSaved={(saved) => selectOrganization(saved.id)}
        />
      )}
      {adding?.kind === "contact" && (
        <ContactForm
          defaultName={adding.name}
          defaultOrganizationId={organizationId}
          onClose={() => setAdding(null)}
          onSaved={selectContact}
        />
      )}
    </FormDialog>
  );
}
