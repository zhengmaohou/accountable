import type { ComponentType } from "react";
import { NavLink } from "react-router";

import { PageHeader } from "../../components/PageHeader";
import { BalanceSheet } from "./BalanceSheet";

/** A report that's built has its Page, and one still to come says what it will show. */
export type Report = { path: string; name: string } & (
  { Page: ComponentType; coming?: never } | { coming: string; Page?: never }
);

/** The four reports, in the order their links show, the first being where the section opens (J14). */
export const REPORTS: [Report, ...Report[]] = [
  {
    path: "/accounting/profit-and-loss",
    name: "Profit and loss",
    coming:
      "This report is coming soon. It will show revenue, expenses by category, and the profit or loss, month by month.",
  },
  {
    path: "/accounting/balance-sheet",
    name: "Balance sheet",
    Page: BalanceSheet,
  },
  {
    path: "/accounting/journal",
    name: "Journal",
    coming:
      "This report is coming soon. It will list every journal entry, with its debits and credits and the invoice, payment or bill it came from.",
  },
  {
    path: "/accounting/aged-balances",
    name: "Aged balances",
    coming:
      "This report is coming soon. It will show what customers owe and what the business owes suppliers, grouped by how overdue it is.",
  },
];

/** One of the Accounting pages: the links to all four, and this one's report, or what it will show (J15). */
export function Accounting({ report }: { report: Report }) {
  return (
    <>
      <PageHeader title="Accounting" tab={report.name}>
        <nav aria-label="Reports" className="flex gap-1">
          {REPORTS.map(({ path, name }) => (
            <NavLink
              key={path}
              to={path}
              className={({ isActive }) =>
                `flex h-9 items-center rounded-control px-3 ${isActive ? "bg-panel font-semibold" : "hover:bg-panel"}`
              }
            >
              {name}
            </NavLink>
          ))}
        </nav>
      </PageHeader>
      <div className="px-5 pb-4">
        {report.Page ? (
          <report.Page />
        ) : (
          <section aria-label={report.name} className="panel px-[18px] py-4">
            <h2>{report.name}</h2>
            <p className="mt-1.5 text-muted">{report.coming}</p>
          </section>
        )}
      </div>
    </>
  );
}
