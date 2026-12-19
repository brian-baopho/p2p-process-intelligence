select
    vendor_id,
    any_value(vendor_name) as vendor_name,
    count(*) as n_items,
    count(distinct company_id) as n_companies,
    sum(item_value_units) as value_units
from {{ ref('fct_items') }}
group by vendor_id
