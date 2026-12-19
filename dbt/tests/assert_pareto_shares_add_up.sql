-- Vendor value shares must add up to 100% and the last cumulative share must be 1.
select sum(value_share) as total, max(cumulative_share) as last_cum
from {{ ref('kpi_vendor_pareto') }}
having abs(sum(value_share) - 1) > 1e-9 or abs(max(cumulative_share) - 1) > 1e-9
