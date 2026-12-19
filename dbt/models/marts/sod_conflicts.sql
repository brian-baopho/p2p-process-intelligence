-- Every segregation-of-duties conflict, with the item's context, for audit follow-up.
select
    s.rule_id,
    s.rule_name,
    s.case_id,
    s.person,
    i.company_id,
    i.vendor_id,
    i.flow,
    i.item_value_units,
    i.in_scope
from {{ ref('int_sod_conflicts') }} s
join {{ ref('fct_items') }} i using (case_id)
