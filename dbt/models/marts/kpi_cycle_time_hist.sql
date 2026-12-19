-- Histogram of days from order to first payment, in 7-day bins, per flow.
-- Pre-aggregated so the app ships a few hundred rows instead of 250,000.
select
    flow,
    least(floor(days_po_to_first_payment / 7) * 7, 364)::int as days_bin,
    count(*) as n_items
from {{ ref('fct_items') }}
where in_scope and days_po_to_first_payment is not null
group by all
