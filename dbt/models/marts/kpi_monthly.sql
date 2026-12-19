select po_month, {{ kpi_columns() }}
from {{ ref('fct_items') }}
where in_scope and po_month is not null
group by po_month
