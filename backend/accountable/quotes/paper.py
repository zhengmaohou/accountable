"""What a quote's PDF says (QT26 to QT28), from the same Document its page shows, so the two can't
differ by a cent. company/layout.py decides how it looks and where it all goes."""

from accountable.company import layout
from accountable.company.lines import money, tax_label
from accountable.quotes.document import Document


def lay_out(quote: Document, look: layout.Look) -> list[layout.Page]:
    """The quote's pages in the look given, whenever it was sent (QT27)."""
    for_whom = (quote.prepared_for.organization, quote.prepared_for.contact)
    document = layout.Document(
        title="Quote",
        tag="Draft" if quote.status == "draft" else None,
        company=layout.Company(**quote.company.model_dump()),
        number=quote.number or "",
        number_label="Number",
        dates=(("Date", quote.quote_date), ("Valid until", quote.valid_until)),
        recipient_label="Prepared for",
        recipient="\n".join(name for name in for_whom if name),
        item_heading="Item",
        lines=[
            layout.PaperLine(line.description, line.quantity, line.unit_price_cents, name=line.name)
            for line in quote.lines
        ],
        sums=(
            ("Subtotal", money(quote.subtotal_cents)),
            (tax_label(quote.tax_label, quote.tax_rate), money(quote.tax_cents)),
        ),
        due=("Total", money(quote.total_cents)),
        as_typed=True,
    )
    return layout.lay_out(document, look)
