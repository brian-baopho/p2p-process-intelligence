select company_id, {{ kpi_columns() }}
from {{ ref('fct_items') }}
where in_scope
group by company_id
