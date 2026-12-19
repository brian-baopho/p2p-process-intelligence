-- Days from order to first payment in whole-day bins (capped at 365) per cube cell, so the
-- dashboard can compute a median for any filter combination, accurate to within a day.
select
    flow,
    coalesce(nullif(spend_area, ''), '(blank)') as spend_area,
    po_month,
    least(floor(days_po_to_first_payment), 365)::int as day,
    count(*) as n_items
from {{ ref('fct_items') }}
where in_scope and po_month is not null and days_po_to_first_payment is not null
group by all
