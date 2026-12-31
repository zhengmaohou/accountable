import { useState } from "react";
import { Link } from "react-router";

import { LoadFailed } from "../components/LoadFailed";
import { LinkedList, SidePanel } from "../components/RecordLayout";
import type { Organization } from "../crm/queries";
import { formatDate } from "../lib/dates";
import { price } from "../lib/money";
import { useToday } from "../lib/useToday";
import { BillForm, type AddSupplierForm } from "./BillForm";
import { StatusChip } from "./BillMarks";
import { statusOf } from "./bills";
import { useBills, type Bill } from "./queries";

/** The most bills the panel lists. With more, See all opens the Bills table for this supplier (BL19). */
const SHOWN = 10;

/** Unpaid bills first, by due date, earliest first, then paid ones, newest bill date first. */
function inPanelOrder(bills: Bill[]): Bill[] {
  const unpaid = bills.filter((bill) => bill.paid_on === null);
  const paid = bills.filter((bill) => bill.paid_on !== null);
  return [
    ...unpaid.sort((a, b) => a.due_date.localeCompare(b.due_date) || a.id - b.id),
    ...paid.sort((a, b) => b.bill_date.localeCompare(a.bill_date) || b.id - a.id),
  ];
}

type Props = { record: Organization; AddSupplier: AddSupplierForm };

/**
 * The Bills panel on an organization's page, which App.tsx hands to the page (R7). Its bills
 * come from the bills area's own route, so nothing in the CRM's replies changes.
 */
export function OrganizationBills({ record, AddSupplier }: Props) {
  const bills = useBills(record.id);
  const today = useToday();
  const [adding, setAdding] = useState(false);
  const theirs = bills.data && inPanelOrder(bills.data);

  return (
    <SidePanel
      title="Bills"
      action={
        <button type="button" className="btn btn-secondary" onClick={() => setAdding(true)}>
          Add bill
        </button>
      }
    >
      <LoadFailed keeping={theirs !== undefined} error={bills.error} onRetry={() => bills.refetch()} />
      {theirs && (
        <LinkedList
          empty="No bills yet."
          items={theirs.slice(0, SHOWN).map((bill) => ({
            key: bill.id,
            to: `/bills/${bill.id}`,
            name: bill.number,
            hint: (
              <>
                Due <span className="num text-[12px]">{formatDate(bill.due_date)}</span>{" "}
                <span className="num ml-1.5 text-[12px]">{price(bill.total_cents)}</span>
              </>
            ),
            end: <StatusChip status={statusOf(bill, today)} />,
          }))}
        />
      )}
      {theirs && theirs.length > SHOWN && (
        <Link to={`/bills?supplier=${record.id}`} className="link mt-1 inline-block font-medium">
          See all {theirs.length} bills
        </Link>
      )}
      {adding && <BillForm supplierId={record.id} AddSupplier={AddSupplier} onClose={() => setAdding(false)} />}
    </SidePanel>
  );
}
