-- Spend cube: value and process quality by spend class (PR = production-related,
-- NPR = non-production) and spend area.
select
    coalesce(nullif(spend_class, ''), '(blank)') as spend_class,
    coalesce(nullif(spend_area, ''), '(blank)') as spend_area,
    {{ kpi_columns() }}
from {{ ref('fct_items') }}
where in_scope
group by all
