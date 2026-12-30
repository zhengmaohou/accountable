import type { CSSProperties } from "react";

import { lineAmount, totals } from "../company/tax";
import { formatDate } from "../lib/dates";
import { price } from "../lib/money";
import type { QuoteDocument as Quote } from "./queries";

/** What the sheet shows of a quote, apart from its lines. */
export type SheetQuote = Pick<
  Quote,
  "number" | "status" | "quote_date" | "valid_until" | "company" | "prepared_for" | "tax_label" | "tax_rate"
>;

/** A line as the sheet draws it, saved or still being typed. */
export type SheetLine = { name: string; description: string | null; quantity: number; unit_price_cents: number };

// The quote document is one design for the preview and the PDF, with its sizes in points
// (docs/specs/quotes.md). The preview draws the sheet at those sizes, scaled to its column:
// a point is one 612th of the sheet's width, as on US Letter.
const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN = 54;

function pt(points: number): string {
  return `calc(${points} * var(--pt))`;
}

/** A font size and the height of its lines, in points. */
function type(size: number, leading: number): CSSProperties {
  return { fontSize: pt(size), lineHeight: pt(leading) };
}

const SHEET: CSSProperties = {
  // cqw is a hundredth of the column's width, so this is a point at the column's scale.
  ["--pt" as string]: `calc(100cqw / ${PAGE_WIDTH})`,
  padding: pt(MARGIN),
  minHeight: pt(PAGE_HEIGHT),
  ...type(10, 14),
};

/** Sales tax (8.875%), with Tax for a blank label (QT13). */
export function taxLabel({ tax_label, tax_rate }: Pick<SheetQuote, "tax_label" | "tax_rate">): string {
  return `${tax_label?.trim() || "Tax"} (${tax_rate}%)`;
}

function isGiven(text: string | null): text is string {
  return text !== null && text.trim() !== "";
}

/**
 * The quote as the customer gets it, drawn from the quote and its lines with the sums the
 * backend does (QT11). It's always in the paper colors, in dark mode too, because it shows
 * the paper. Everything typed is plain text, with its line breaks kept (QT28).
 */
export function QuoteDocument({ quote, lines }: { quote: SheetQuote; lines: SheetLine[] }) {
  const sums = totals(lines, quote.tax_rate);
  const details = [quote.company.address, quote.company.email, quote.company.phone].filter(isGiven);
  const forWhom = [quote.prepared_for.organization, quote.prepared_for.contact];

  return (
    <section aria-label="Quote document" className="@container">
      <div className="flex flex-col rounded-panel bg-paper font-sans text-paper-ink" style={SHEET}>
        <div className="flex items-start justify-between" style={{ gap: pt(24) }}>
          <div data-testid="company" className="min-w-0 break-words" style={{ maxWidth: pt(270) }}>
            {isGiven(quote.company.name) && (
              <p className="font-semibold whitespace-pre-wrap" style={type(18, 23)}>
                {quote.company.name}
              </p>
            )}
            {details.map((detail, index) => (
              <p key={index} className="whitespace-pre-wrap text-paper-muted" style={type(9, 13)}>
                {detail}
              </p>
            ))}
          </div>
          <div className="flex-none" style={{ width: pt(200) }}>
            <div className="flex items-center" style={{ gap: pt(10) }}>
              <p className="font-semibold" style={type(24, 28)}>
                Quote
              </p>
              {quote.status === "draft" && (
                <span
                  className="rounded-full bg-paper-band font-semibold text-paper-muted"
                  style={{ ...type(9, 16), padding: `0 ${pt(8)}` }}
                >
                  Draft
                </span>
              )}
            </div>
            <dl style={{ marginTop: pt(8) }}>
              {quote.number !== null && <Fact label="Number" value={quote.number} />}
              <Fact label="Date" value={formatDate(quote.quote_date)} />
              <Fact label="Valid until" value={formatDate(quote.valid_until)} />
            </dl>
          </div>
        </div>

        {forWhom.some(isGiven) && (
          <div data-testid="prepared-for" className="break-words" style={{ marginTop: pt(24) }}>
            <p className="font-semibold text-paper-muted" style={type(9, 16)}>
              Prepared for
            </p>
            {isGiven(forWhom[0]) && (
              <p className="font-semibold whitespace-pre-wrap" style={type(11, 15)}>
                {forWhom[0]}
              </p>
            )}
            {isGiven(forWhom[1]) && (
              <p className="whitespace-pre-wrap" style={type(10, 14)}>
                {forWhom[1]}
              </p>
            )}
          </div>
        )}

        <table className="w-full border-separate border-spacing-0" style={{ marginTop: pt(22) }}>
          <thead>
            <tr className="text-paper-muted" style={type(9, 22)}>
              <Heading first>Item</Heading>
              <Heading>Qty</Heading>
              <Heading>Unit price</Heading>
              <Heading last>Amount</Heading>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => (
              <tr key={index} className="align-top">
                <td className="break-words" style={{ padding: `${pt(10)} 0 0 ${pt(10)}` }}>
                  <p className="font-semibold whitespace-pre-wrap" style={type(10, 14)}>
                    {line.name}
                  </p>
                  {isGiven(line.description) && (
                    <p className="whitespace-pre-wrap text-paper-muted" style={type(9, 12)}>
                      {line.description}
                    </p>
                  )}
                </td>
                <Figure>{line.quantity.toLocaleString("en-US")}</Figure>
                <Figure>{price(line.unit_price_cents)}</Figure>
                <Figure last>{price(lineAmount(line))}</Figure>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="ml-auto" style={{ marginTop: pt(16), minWidth: pt(220) }}>
          <Sum label="Subtotal" cents={sums.subtotal_cents} />
          <Sum label={taxLabel(quote)} cents={sums.tax_cents} />
          <div
            className="flex items-center justify-between bg-sea-green"
            style={{ gap: pt(18), marginTop: pt(4), padding: `0 ${pt(10)}`, height: pt(28), borderRadius: pt(6) }}
          >
            <dt className="font-semibold" style={type(11, 28)}>
              Total
            </dt>
            <dd className="font-mono" style={type(12, 28)}>
              {price(sums.total_cents)}
            </dd>
          </div>
        </dl>

        {quote.number !== null && (
          <p
            data-testid="foot"
            className="mt-auto font-mono text-paper-muted"
            style={{ ...type(8, 10), paddingTop: pt(24) }}
          >
            {quote.number}
          </p>
        )}
      </div>
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between" style={{ gap: pt(12) }}>
      <dt className="font-semibold text-paper-muted" style={type(9, 16)}>
        {label}
      </dt>
      <dd className="font-mono" style={type(10, 16)}>
        {value}
      </dd>
    </div>
  );
}

function Heading({ children, first, last }: { children: string; first?: boolean; last?: boolean }) {
  const radius = pt(6);
  return (
    <th
      scope="col"
      className={`bg-paper-band font-semibold whitespace-nowrap ${first ? "w-full text-left" : "text-right"}`}
      style={{
        paddingLeft: first ? pt(10) : pt(18),
        paddingRight: last ? pt(10) : 0,
        borderRadius: first ? `${radius} 0 0 ${radius}` : last ? `0 ${radius} ${radius} 0` : undefined,
      }}
    >
      {children}
    </th>
  );
}

function Figure({ children, last }: { children: string; last?: boolean }) {
  return (
    <td
      className="text-right font-mono whitespace-nowrap"
      style={{ ...type(9.5, 14), padding: `${pt(10)} ${last ? pt(10) : 0} 0 ${pt(18)}` }}
    >
      {children}
    </td>
  );
}

function Sum({ label, cents }: { label: string; cents: number }) {
  return (
    <div className="flex items-baseline justify-between" style={{ gap: pt(18), padding: `0 ${pt(10)}` }}>
      <dt className="break-words whitespace-pre-wrap" style={type(10, 18)}>
        {label}
      </dt>
      <dd className="flex-none font-mono" style={type(10, 18)}>
        {price(cents)}
      </dd>
    </div>
  );
}
