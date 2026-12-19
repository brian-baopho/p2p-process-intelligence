-- Directly-follows graph: how often activity B comes straight after activity A in the
-- same item, and how long that hand-over takes. This is the "process map" of process
-- mining, computed in plain SQL.
with e as (
    select
        f.case_id,
        f.activity,
        f.event_ts,
        lead(f.activity) over (partition by f.case_id order by f.event_seq) as next_activity,
        lead(f.event_ts) over (partition by f.case_id order by f.event_seq) as next_ts
    from {{ ref('fct_events') }} f
    join {{ ref('fct_items') }} i using (case_id)
    where i.in_scope
),

edges as (
    select
        activity as from_activity,
        coalesce(next_activity, '(end)') as to_activity,
        count(*) as n_transitions,
        count(distinct case_id) as n_items,
        median(date_diff('second', event_ts, next_ts) / 3600.0) as median_hours
    from e
    group by all
),

starts as (
    select '(start)' as from_activity, activity as to_activity,
           count(*) as n_transitions, count(*) as n_items, null::double as median_hours
    from {{ ref('fct_events') }} f
    join {{ ref('fct_items') }} i using (case_id)
    where i.in_scope and f.event_seq = 1
    group by all
)

select * from edges
union all
select * from starts
