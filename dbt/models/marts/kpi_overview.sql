-- One row: the headline numbers for the README, the app and the findings memo.
select
    {{ kpi_columns() }},
    (select count(*) from {{ ref('fct_items') }} where not in_scope) as n_items_excluded_bad_dates,
    (select count(*) from {{ ref('fct_events') }}) as n_events,
    (select count(distinct resource) from {{ ref('fct_events') }}
        where resource_kind = 'person') as n_people,
    (select count(distinct company_id) from {{ ref('fct_items') }}) as n_companies,
    (select count(distinct vendor_id) from {{ ref('fct_items') }}) as n_vendors,
    median(days_po_to_first_payment) filter (where has_rework) as median_days_po_to_payment_rework,
    median(days_po_to_first_payment) filter (where not has_rework) as median_days_po_to_payment_no_rework
from {{ ref('fct_items') }}
where in_scope
