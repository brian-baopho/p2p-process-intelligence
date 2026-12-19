select vendor_id, any_value(vendor_name) as vendor_name, {{ kpi_columns() }}
from {{ ref('fct_items') }}
where in_scope
group by vendor_id
