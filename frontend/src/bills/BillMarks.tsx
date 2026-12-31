import { CircleCheck, Undo2 } from "lucide-react";
import type { ReactNode } from "react";

import { Chip, type ChipTone } from "../components/Chip";
import type { RowExtra } from "../components/DataTable";
import type { HeaderAction } from "../components/RecordLayout";
import { CATEGORIES, STATUS_NAMES, type Status } from "./bills";
import type { Bill, Category } from "./queries";

// The tones agreed for quotes, invoices and bills: waiting on someone, late, and settled.
const STATUS_TONES: Record<Status, ChipTone> = { unpaid: "info", overdue: "alert", paid: "seaGreen" };

export function StatusChip({ status }: { status: Status }) {
  return <Chip tone={STATUS_TONES[status]}>{STATUS_NAMES[status]}</Chip>;
}

/** A dot in the category's color before its name. Never a chip, so it can't be taken for a status (BL6). */
export function CategoryMark({ category }: { category: Category }) {
  const { name, color } = CATEGORIES.find((each) => each.key === category)!;
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden="true" className="size-2 flex-none rounded-full" style={{ background: color }} />
      {name}
    </span>
  );
}

type Mark = (id: number, paid: boolean) => void;

/** Mark paid on an unpaid bill, and Mark unpaid on a paid one, each undoing the other (BL9). */
function marking(bill: Bill, iconSize: number): { paying: boolean; icon: ReactNode } {
  const paying = bill.paid_on === null;
  const Icon = paying ? CircleCheck : Undo2;
  return { paying, icon: <Icon size={iconSize} aria-hidden="true" /> };
}

/** The button before Edit on a bill's row. */
export function rowMark(bill: Bill, mark: Mark): RowExtra {
  const { paying, icon } = marking(bill, 16);
  return {
    name: `Mark ${bill.number} from ${bill.organization_name} ${paying ? "paid" : "unpaid"}`,
    icon,
    onClick: () => mark(bill.id, paying),
  };
}

/** The button before Edit on a bill's page. */
export function headerMark(bill: Bill, mark: Mark, pending: boolean): HeaderAction {
  const { paying, icon } = marking(bill, 15);
  return { label: paying ? "Mark paid" : "Mark unpaid", icon, onClick: () => mark(bill.id, paying), pending };
}
