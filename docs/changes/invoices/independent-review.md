# Independent review

## Important

- **Invoice rendering can be driven into quadratic work with accepted settings text** — [layout.py](../../../backend/accountable/invoices/layout.py#L171). `_break` measures the whole growing prefix once for every character, so one long unbroken word takes quadratic time. Settings accepts unbounded `company_name`, `address`, `email`, `phone`, and `tax_label` text ([schemas.py](../../../backend/accountable/company/schemas.py#L197)); those fields reach `wrap` when invoice previews and PDFs are rendered. A signed-in teammate can save a long single-token value and then tie up request workers by opening invoice previews or downloading PDFs. Bound the relevant input lengths or make word breaking linear and stop once the display limit is reached.
