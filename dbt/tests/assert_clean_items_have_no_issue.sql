-- A clean item can never carry any issue flag: guards the is_clean logic itself.
select case_id
from {{ ref('fct_items') }}
where is_clean
  and (has_rework or invoice_before_po or paid_before_goods_receipt or has_sod_conflict
       or not is_completed)
