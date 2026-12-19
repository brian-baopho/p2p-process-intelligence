-- Vendor watchlist. A transparent score from 0 to 100 built from three observable signals:
--   after-the-fact buying  (share of the vendor's items invoiced before the order)
--   rework                 (share of items changed, cancelled or reversed)
--   payment blocks         (share of invoiced items whose payment block had to be lifted)
-- Each signal is rescaled from 0 (lowest scored vendor) to 1 (highest), so the three are
-- on the same scale and a vendor far worse than the rest stands out, then weighted (dbt
-- vars, default 50/30/20). Only vendors with enough
-- invoiced items are scored. The score ranks vendors for a conversation; it is not a verdict.
with v as (
    select
        vendor_id,
        any_value(vendor_name) as vendor_name,
        count(*) as n_items,
        count(*) filter (where expects_invoice) as n_invoiced_items,
        coalesce(sum(item_value_units), 0) as value_units,
        avg(invoice_before_po::int) filter (where expects_invoice) as after_the_fact_rate,
        avg(has_rework::int) as rework_rate,
        avg((n_payment_block_releases > 0)::int) filter (where expects_invoice) as payment_block_rate
    from {{ ref('fct_items') }}
    where in_scope
    group by vendor_id
    having count(*) filter (where expects_invoice) >= {{ var('vendor_min_items') }}
),

ranked as (
    select
        *,
        coalesce((after_the_fact_rate - min(after_the_fact_rate) over ()) / nullif(max(after_the_fact_rate) over () - min(after_the_fact_rate) over (), 0), 0)
            as after_the_fact_scaled,
        coalesce((rework_rate - min(rework_rate) over ()) / nullif(max(rework_rate) over () - min(rework_rate) over (), 0), 0)
            as rework_scaled,
        coalesce((payment_block_rate - min(payment_block_rate) over ()) / nullif(max(payment_block_rate) over () - min(payment_block_rate) over (), 0), 0)
            as payment_block_scaled
    from v
)

select
    *,
    round(
        {{ var('risk_weight_after_the_fact') }} * after_the_fact_scaled
        + {{ var('risk_weight_rework') }} * rework_scaled
        + {{ var('risk_weight_payment_block') }} * payment_block_scaled,
        1
    ) as risk_score,
    row_number() over (
        order by
            {{ var('risk_weight_after_the_fact') }} * after_the_fact_scaled
            + {{ var('risk_weight_rework') }} * rework_scaled
            + {{ var('risk_weight_payment_block') }} * payment_block_scaled desc,
            value_units desc,
            vendor_id
    ) as risk_rank
from ranked
