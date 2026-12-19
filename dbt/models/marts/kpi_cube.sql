-- Additive KPI cube for the dashboard filters. Every column is a count or a sum, so the app
-- can add up any combination of flow, spend area and month and divide afterwards, without
-- shipping item-level data. Rates are always computed as sum(numerator) / sum(denominator),
-- never as an average of rates. The definitions mirror dbt/macros/kpi_columns.sql, and
-- tests/test_cube.py checks that the cube adds up to kpi_overview.
select
    flow,
    coalesce(nullif(spend_area, ''), '(blank)') as spend_area,
    po_month,
    count(*) as n_items,
    coalesce(sum(item_value_units), 0) as value_units,
    count(*) filter (where expects_invoice) as n_invoiced_items,
    count(*) filter (where is_completed) as n_completed,
    count(*) filter (where is_completed and is_clean) as n_clean,
    count(*) filter (where invoice_before_po) as n_invoice_before_po,
    coalesce(sum(item_value_units) filter (where invoice_before_po), 0) as invoice_before_po_value_units,
    count(*) filter (where needs_goods_receipt and first_cleared_at is not null) as n_paid_3way,
    count(*) filter (where paid_before_goods_receipt) as n_paid_before_goods_receipt,
    count(*) filter (where has_rework) as n_rework,
    count(*) filter (where has_sod_conflict) as n_sod_conflict_items
from {{ ref('fct_items') }}
where in_scope and po_month is not null
group by all
