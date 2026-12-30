"""The made-up company whose settings a new database starts with (B12).

Its email uses the reserved .example domain and its phone number is in the 555-0100
to 555-0199 range kept for fiction, so nothing points at a real company (M5). Its
invoices have a look of their own: the Modern design, an indigo and a made-up logo.
"""

from datetime import datetime
from pathlib import Path

from sqlalchemy import Connection, update

from accountable import who
from accountable.company.logo import Logo
from accountable.company.tables import company_settings
from accountable.users import TEAMMATES, add_missing_teammates

SAMPLE_COMPANY = {
    "company_name": "Plainsong Systems",
    "address": "48 Orchard Row, Suite 210\nBrooklyn, NY 11201",
    "email": "accounts@plainsong.example",
    "phone": "(718) 555-0142",
    "tax_label": "Sales tax",
    "tax_rate": 8875,
    "payment_terms_days": 30,
    "quote_prefix": "QT-",
    "invoice_prefix": "INV-",
    "design": "modern",
    # An indigo, at 6.83:1 on white (B19).
    "accent_color": "#3B4CCA",
}

SAMPLE_LOGO = Path(__file__).with_name("sample_logo.png")
"""A mark beside the company's name, in its accent color."""

[DANA_WHITFIELD] = [teammate.id for teammate in TEAMMATES if teammate.name == "Dana Whitfield"]


def sample_logo() -> Logo:
    return Logo(data=SAMPLE_LOGO.read_bytes(), type="image/png")


def fill(conn: Connection, now: datetime) -> None:
    """Writes the sample company over the settings, its logo included, put down to Dana Whitfield at this moment (M7)."""
    add_missing_teammates(conn)
    logo = sample_logo()
    conn.execute(
        update(company_settings)
        .where(company_settings.c.id == 1)
        .values(
            **SAMPLE_COMPANY,
            logo=logo.data,
            logo_type=logo.type,
            logo_fingerprint=logo.fingerprint,
            **who.changed(DANA_WHITFIELD, now),
        )
    )
