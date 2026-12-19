-- One row per event. Events are ordered by time; events with the same timestamp keep
-- the order in which they appear in the XES file.
with events as (
    select
        case_id,
        event_index,
        activity,
        resource,
        ts_utc::timestamp as event_ts,
        net_worth_eur as value_units
    from {{ source('raw', 'events') }}
)

select
    case_id || '#' || lpad(event_index::varchar, 4, '0') as event_id,
    case_id,
    row_number() over (partition by case_id order by event_ts, event_index) as event_seq,
    activity,
    resource,
    case
        when resource like 'batch%' then 'batch'
        when resource = 'NONE' or resource is null then 'none'
        else 'person'
    end as resource_kind,
    event_ts,
    value_units,
    event_ts < '{{ var("period_start_plausible", "2017-01-01") }}'::timestamp
        or event_ts >= '{{ var("period_end_plausible", "2019-02-01") }}'::timestamp
        as is_implausible_date
from events
