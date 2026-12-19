-- Event-level fact table for process mining and for drill-down in Power BI.
select
    e.event_id,
    e.case_id,
    e.event_seq,
    e.activity,
    c.stage,
    c.is_rework,
    e.resource,
    e.resource_kind,
    e.event_ts,
    e.value_units,
    e.is_implausible_date
from {{ ref('stg_events') }} e
left join {{ ref('activity_catalog') }} c using (activity)
