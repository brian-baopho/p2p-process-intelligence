-- Spend concentration: vendors ranked by order value with ABC classes.
-- A = the vendors that make up the first 80% of value, B = the next 15%, C = the rest.
-- The class is decided by the cumulative share *before* the vendor, so the vendor that
-- crosses 80% still counts as A.
with v as (
    select
        vendor_id,
        any_value(vendor_name) as vendor_name,
        count(*) as n_items,
        coalesce(sum(item_value_units), 0) as value_units
    from {{ ref('fct_items') }}
    where in_scope
    group by vendor_id
),

ranked as (
    select
        *,
        row_number() over (order by value_units desc, vendor_id) as value_rank,
        value_units / sum(value_units) over () as value_share,
        sum(value_units) over (order by value_units desc, vendor_id)
            / sum(value_units) over () as cumulative_share
    from v
)

select
    *,
    case
        when cumulative_share - value_share < 0.80 then 'A'
        when cumulative_share - value_share < 0.95 then 'B'
        else 'C'
    end as abc_class
from ranked
