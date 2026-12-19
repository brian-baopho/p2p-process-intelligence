select (select count(*) from {{ source('raw', 'events') }}) as raw_events,
       (select count(*) from {{ ref('fct_events') }}) as fact_events
where raw_events <> fact_events
