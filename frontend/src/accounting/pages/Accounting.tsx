import type { ComponentType } from "react";
import { NavLink } from "react-router";

import { PageHeader } from "../../components/PageHeader";
import { BalanceSheet } from "./BalanceSheet";

/** A report that's built has its Page, and one still to come says what it will show. */
export type Report = { path: string; name: string } & (
  { Page: ComponentType; coming?: never } | { coming: string; Page?: never }
);

/** Every report but Aged balances, which has its own route, in link order, the first being where the section opens (J14). */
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
];

const AGED_BALANCES = { path: "/accounting/aged-balances", name: "Aged balances" };

/** The top of each of the section's four pages: its title, and the links to all of them (J14). */
export function ReportHeader({ name }: { name: string }) {
  return (
    <PageHeader title="Accounting" tab={name}>
      <nav aria-label="Reports" className="flex gap-1">
        {[...REPORTS, AGED_BALANCES].map((report) => (
          <NavLink
            key={report.path}
            to={report.path}
            className={({ isActive }) =>
              `flex h-9 items-center rounded-control px-3 ${isActive ? "bg-panel font-semibold" : "hover:bg-panel"}`
            }
          >
            {report.name}
          </NavLink>
        ))}
      </nav>
    </PageHeader>
  );
}

/** One of the reports in REPORTS: the header, and its page, or what it will show (J15). */
export function Accounting({ report }: { report: Report }) {
  return (
    <>
      <ReportHeader name={report.name} />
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
