-- Every rate in the headline table must be a share between 0 and 1.
select *
from {{ ref('kpi_overview') }}
where not (clean_rate between 0 and 1)
   or not (invoice_before_po_rate between 0 and 1)
   or not (paid_before_goods_receipt_rate between 0 and 1)
   or not (rework_rate between 0 and 1)
