select spend_area, {{ kpi_columns() }}
from {{ ref('fct_items') }}
where in_scope
group by spend_area
