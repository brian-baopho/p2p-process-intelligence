select
    company_id,
    count(*) as n_items,
    count(distinct po_id) as n_purchase_orders,
    count(distinct vendor_id) as n_vendors,
    sum(item_value_units) as value_units
from {{ ref('fct_items') }}
group by company_id
