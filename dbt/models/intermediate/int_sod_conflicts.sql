-- Segregation-of-duties conflicts: the same named person did both activities of a rule
-- on the same item. Batch jobs and empty users are not people, so they never count.
with person_steps as (
    select distinct case_id, activity, resource
    from {{ ref('stg_events') }}
    where resource_kind = 'person'
)

select
    r.rule_id,
    r.rule_name,
    a.case_id,
    a.resource as person
from {{ ref('sod_rules') }} r
join person_steps a on a.activity = r.activity_a
join person_steps b
    on b.case_id = a.case_id
    and b.activity = r.activity_b
    and b.resource = a.resource
