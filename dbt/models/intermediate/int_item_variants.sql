-- The variant of an item is its sequence of activities, in time order.
-- Repeated identical steps are collapsed (A, B, B, C -> A, B, C) so that an item with
-- twelve monthly goods receipts shows the same shape as one with a single receipt.
with ordered as (
    select
        case_id,
        event_seq,
        activity,
        lag(activity) over (partition by case_id order by event_seq) as prev_activity
    from {{ ref('stg_events') }}
)

select
    case_id,
    string_agg(activity, ' > ' order by event_seq) as variant,
    md5(string_agg(activity, ' > ' order by event_seq)) as variant_id,
    count(*) as n_steps
from ordered
where prev_activity is null or prev_activity <> activity
group by case_id
