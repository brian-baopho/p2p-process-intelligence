-- Which kinds of rework happen most, and how much slower are items that have them?
with rework_items as (
    select distinct e.case_id, e.activity
    from {{ ref('fct_events') }} e
    where e.is_rework
)

select
    r.activity,
    count(*) as n_items,
    count(*) / (select count(*) from {{ ref('fct_items') }} where in_scope) as share_of_items,
    sum(i.item_value_units) as value_units_touched,
    median(i.days_po_to_first_payment) as median_days_po_to_payment
from rework_items r
join {{ ref('fct_items') }} i using (case_id)
where i.in_scope
group by r.activity
