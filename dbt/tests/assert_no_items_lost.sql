-- The fact table must keep every item from the raw log: nothing dropped by a join.
select (select count(*) from {{ source('raw', 'items') }}) as raw_items,
       (select count(*) from {{ ref('fct_items') }}) as fact_items
where raw_items <> fact_items
