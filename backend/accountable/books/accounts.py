"""The chart of accounts (J1, J2): fixed, kept here and not in the database.

Nothing else in the backend names an account's key, and the sign rule for a balance lives here.
"""

from dataclasses import dataclass

ASSET, LIABILITY, EQUITY, REVENUE, EXPENSE = "asset", "liability", "equity", "revenue", "expense"

CASH, RECEIVABLE, PAYABLE, TAX_PAYABLE = "cash", "receivable", "payable", "tax_payable"
OWNERS_EQUITY, REVENUE_ACCOUNT = "owners_equity", "revenue"


@dataclass(frozen=True)
class Account:
    key: str
    name: str
    type: str

    @property
    def debit_normal(self) -> bool:
        """Assets and expenses are on their usual side with debits."""
        return self.type in (ASSET, EXPENSE)


# In the order the spec gives them. The expense accounts follow the bill categories (E6).
CHART = (
    Account(CASH, "Cash", ASSET),
    Account(RECEIVABLE, "Receivable", ASSET),
    Account(PAYABLE, "Payable", LIABILITY),
    Account(TAX_PAYABLE, "Tax payable", LIABILITY),
    Account(OWNERS_EQUITY, "Owner's equity", EQUITY),
    Account(REVENUE_ACCOUNT, "Revenue", REVENUE),
    Account("expense_software", "Software", EXPENSE),
    Account("expense_contractors", "Contractors", EXPENSE),
    Account("expense_travel", "Travel", EXPENSE),
    Account("expense_office", "Office", EXPENSE),
    Account("expense_marketing", "Marketing", EXPENSE),
    Account("expense_other", "Other", EXPENSE),
)
KEYS = tuple(account.key for account in CHART)
BY_KEY = {account.key: account for account in CHART}


def expense_for(category: str) -> str:
    """The expense account for a bill's category key."""
    return f"expense_{category}"


@dataclass(frozen=True)
class Figure:
    """One figure of the balance sheet, and the accounts behind it (Z2, Z14)."""

    key: str
    """The reply's field for it, without its "_cents"."""
    accounts: tuple[str, ...]


# What the business owns, then what it owes and what belongs to the owner, each in the column's order.
OWNED = (Figure("cash", (CASH,)), Figure("receivable", (RECEIVABLE,)))
OWED = (
    Figure("payable", (PAYABLE,)),
    Figure("tax_payable", (TAX_PAYABLE,)),
    Figure("owners_equity", (OWNERS_EQUITY,)),
    # All revenue less all expenses, since the books are never closed.
    Figure("profit", tuple(account.key for account in CHART if account.type in (REVENUE, EXPENSE))),
)


def figure(which: Figure, totals: dict[str, tuple[int, int]], *, owned: bool) -> int:
    """What the figure comes to: debits less credits for what's owned, and credits less debits for what's
    owed, which for the profit is the revenue less the expenses."""
    net = sum(debits - credits for debits, credits in (totals.get(key, (0, 0)) for key in which.accounts))
    return net if owned else -net


def balance(key: str, debits: int, credits: int) -> int:
    """Above zero when the account is on its usual side."""
    return debits - credits if BY_KEY[key].debit_normal else credits - debits
