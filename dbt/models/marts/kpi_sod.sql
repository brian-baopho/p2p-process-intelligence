select
    r.rule_id,
    r.rule_name,
    r.why_it_matters,
    count(distinct c.case_id) as n_items,
    count(distinct c.person) as n_people,
    coalesce(sum(c.item_value_units), 0) as value_units
from {{ ref('sod_rules') }} r
left join {{ ref('sod_conflicts') }} c on c.rule_id = r.rule_id and c.in_scope
group by all
