-- How many distinct paths do items take, and how much do the most common ones cover?
with v as (
    select
        variant_id,
        any_value(variant) as variant,
        any_value(n_steps) as n_steps,
        any_value(flow) as example_flow,
        count(*) as n_items,
        avg(days_po_to_first_payment) as avg_days_po_to_payment,
        avg(is_clean::int) filter (where is_completed) as clean_rate
    from {{ ref('fct_items') }}
    where in_scope
    group by variant_id
)

select
    row_number() over (order by n_items desc, variant_id) as variant_rank,
    *,
    n_items / sum(n_items) over () as share_of_items,
    sum(n_items) over (order by n_items desc, variant_id) / sum(n_items) over () as cumulative_share
from v
