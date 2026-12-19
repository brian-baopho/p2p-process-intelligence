select flow, {{ kpi_columns() }}
from {{ ref('fct_items') }}
where in_scope
group by flow
