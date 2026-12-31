import { ConfirmDelete } from "../components/ConfirmDelete";
import { useNotify } from "../lib/notify";
import { useDeleteRecord } from "../lib/records";
import type { Bill } from "./queries";

type Props = { bill: Bill; onClose: () => void; onDeleted?: () => void };

/** Any bill can be deleted, paid or unpaid. Nothing hangs off one, so there are no counts to give (BL16). */
export function DeleteBill({ bill, onClose, onDeleted }: Props) {
  const remove = useDeleteRecord("bills", bill.id);
  const notify = useNotify();

  async function confirm() {
    try {
      await remove.mutateAsync();
      notify.success("Bill deleted.");
      onClose();
      onDeleted?.();
    } catch (error) {
      notify.error(error instanceof Error ? error.message : "Something went wrong.");
    }
  }

  return (
    <ConfirmDelete
      title={`Delete bill ${bill.number} from ${bill.organization_name}?`}
      message="It will leave its supplier's page and the dashboard's figures. This can't be undone."
      confirmLabel="Delete bill"
      pending={remove.isPending}
      onConfirm={confirm}
      onClose={onClose}
    />
  );
}
