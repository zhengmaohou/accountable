import { AlertDialog } from "radix-ui";
import { useRef } from "react";

type Props = {
  title: string;
  message: string;
  confirmLabel: string;
  pending?: boolean;
  /** Resolves when the step has finished, so a second press can't start another. */
  onConfirm: () => Promise<void>;
  onClose: () => void;
};

/**
 * Asks first before a step that can't be undone and isn't a delete, such as issuing an invoice.
 * ConfirmDelete is worded and colored for deletes. This one's button is a main button.
 */
export function Confirm({ title, message, confirmLabel, pending, onConfirm, onClose }: Props) {
  const confirming = useRef(false);

  async function confirm() {
    // The button only disables once the page redraws, which a quick second press can beat.
    if (confirming.current) return;
    confirming.current = true;
    try {
      await onConfirm();
    } finally {
      confirming.current = false;
    }
  }

  return (
    <AlertDialog.Root open onOpenChange={(open) => !open && onClose()}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-40 grid animate-fade-in place-items-center bg-veil p-6">
          <AlertDialog.Content className="w-full max-w-[460px] rounded-panel bg-raised p-6 shadow-(--shadow-dialog)">
            <AlertDialog.Title className="line-clamp-2 text-[20px] leading-7 font-semibold break-words">
              {title}
            </AlertDialog.Title>
            <AlertDialog.Description className="mt-2 min-h-10">{message}</AlertDialog.Description>
            <div className="mt-5 flex justify-end gap-2">
              <AlertDialog.Cancel className="btn btn-secondary">Cancel</AlertDialog.Cancel>
              <button type="button" className="btn btn-primary" disabled={pending} onClick={confirm}>
                {confirmLabel}
              </button>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Overlay>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
