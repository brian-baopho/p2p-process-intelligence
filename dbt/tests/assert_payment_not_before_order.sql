-- In scope, no invoice can be cleared before its order item was created.
-- If this ever fails, the cycle-time KPI would be built on broken timestamps.
select case_id, days_po_to_first_payment
from {{ ref('fct_items') }}
where in_scope and days_po_to_first_payment < 0
