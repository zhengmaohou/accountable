import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { LoadFailed } from "../../components/LoadFailed";
import { MissingRecord } from "../../components/MissingRecord";
import { AddedAndChanged, Detail, RecordColumns, RecordHeader, SidePanel } from "../../components/RecordLayout";
import { ApiError } from "../../lib/api";
import { formatDate } from "../../lib/dates";
import { price } from "../../lib/money";
import { useToday } from "../../lib/useToday";
import { recordId } from "../../lib/validate";
import { BillForm, type AddSupplierForm } from "../BillForm";
import { CategoryMark, StatusChip, headerMark } from "../BillMarks";
import { statusOf } from "../bills";
import { DeleteBill } from "../DeleteBill";
import { useBill, useMarkBill } from "../queries";

type Props = { AddSupplier: AddSupplierForm };

const MISSING = <MissingRecord word="bill" to="/bills" section="Bills" />;

/** A bill's page (BL18). There's no timeline, because nothing is logged against a bill. */
export function Bill({ AddSupplier }: Props) {
  const id = recordId(useParams().id);
  if (id === null) return MISSING;
  return <BillRecord id={id} AddSupplier={AddSupplier} />;
}

function BillRecord({ id, AddSupplier }: Props & { id: number }) {
  const navigate = useNavigate();
  const bill = useBill(id);
  const { mark, pending } = useMarkBill();
  const today = useToday();
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null);
  const close = () => setDialog(null);

  if (bill.error instanceof ApiError && bill.error.kind === "missing") return MISSING;
  if (!bill.data) return <LoadFailed onPage error={bill.error} onRetry={() => bill.refetch()} />;
  const record = bill.data;

  return (
    <>
      <RecordHeader
        title={`Bill ${record.number}`}
        number={record.number}
        chips={<StatusChip status={statusOf(record, today)} />}
        // Marking a bill stays on its page.
        extra={headerMark(record, mark, pending)}
        onEdit={() => setDialog("edit")}
        onDelete={() => setDialog("delete")}
      />
      <LoadFailed onPage keeping error={bill.error} onRetry={() => bill.refetch()} />
      <RecordColumns
        side={
          <SidePanel title="Details">
            <p className="num text-[24px] leading-[30px] font-medium tracking-[-0.02em]">{price(record.total_cents)}</p>
            <dl className="mt-1">
              <Detail label="Supplier">
                <Link to={`/organizations/${record.organization_id}`} className="link">
                  {record.organization_name}
                </Link>
              </Detail>
              <Detail label="Category">
                <CategoryMark category={record.category} />
              </Detail>
              <Detail label="Bill date">
                <span className="num text-[13px]">{formatDate(record.bill_date)}</span>
              </Detail>
              <Detail label="Due date">
                <span className="num text-[13px]">{formatDate(record.due_date)}</span>
              </Detail>
              <Detail label="Amount before tax">
                <span className="num text-[13px]">{price(record.amount_cents)}</span>
              </Detail>
              <Detail label="Tax">
                <span className="num text-[13px]">{price(record.tax_cents)}</span>
              </Detail>
              {record.paid_on && (
                <Detail label="Date paid">
                  <span className="num text-[13px]">{formatDate(record.paid_on)}</span>
                </Detail>
              )}
            </dl>
            <AddedAndChanged record={record} />
          </SidePanel>
        }
      >
        <SidePanel title="Notes">
          {record.notes ? (
            <p className="whitespace-pre-wrap">{record.notes}</p>
          ) : (
            <p className="text-muted">No notes.</p>
          )}
        </SidePanel>
      </RecordColumns>
      {dialog === "edit" && <BillForm record={record} AddSupplier={AddSupplier} onClose={close} />}
      {dialog === "delete" && <DeleteBill bill={record} onClose={close} onDeleted={() => navigate("/bills")} />}
    </>
  );
}
