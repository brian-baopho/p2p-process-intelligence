-- The score is a weighted sum of signals rescaled to 0-1, so it must lie between 0 and 100,
-- and the weights must add up to 100.
select vendor_id, risk_score
from {{ ref('vendor_risk') }}
where risk_score < 0 or risk_score > 100
   or {{ var('risk_weight_after_the_fact') }} + {{ var('risk_weight_rework') }}
      + {{ var('risk_weight_payment_block') }} <> 100
