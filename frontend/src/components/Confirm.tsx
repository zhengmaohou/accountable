import { AlertDialog } from "radix-ui";
import { useRef } from "react";

type Props = {
  title: string;
  message: string;
  confirmLabel: string;
  pending?: boolean;
  /** Resolves when the work has finished, so a second press can't start it again. */
  onConfirm: () => Promise<void>;
  onClose: () => void;
};

/**
 * Asks first, before something that can't be undone but isn't a delete, such as marking a
 * quote as sent or issuing an invoice. ConfirmDelete is worded and colored for deletes. This
 * one's button is a main button.
 */
export function Confirm({ title, message, confirmLabel, pending, onConfirm, onClose }: Props) {
  const working = useRef(false);

  async function confirm() {
    // The button only disables once the page redraws, which a quick second press can beat.
    if (working.current) return;
    working.current = true;
    try {
      await onConfirm();
    } finally {
      working.current = false;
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
            <AlertDialog.Description className="mt-2 min-h-10 break-words">{message}</AlertDialog.Description>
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
