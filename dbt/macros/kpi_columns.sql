{#- The KPI definitions, written once and reused by every kpi_* table so that
    "clean rate" means exactly the same thing on every page and in every slice. -#}
{% macro kpi_columns() %}
    count(*) as n_items,
    count(distinct po_id) as n_purchase_orders,
    sum(item_value_units) as value_units,
    count(*) filter (where expects_invoice) as n_invoiced_items,
    count(*) filter (where is_completed) as n_completed,
    -- Share of paid items that went straight through: no rework, no invoice dated before
    -- the order, not paid before goods receipt, no segregation-of-duties conflict.
    avg(is_clean::int) filter (where is_completed) as clean_rate,
    count(*) filter (where invoice_before_po) as n_invoice_before_po,
    avg(invoice_before_po::int) filter (where expects_invoice) as invoice_before_po_rate,
    coalesce(sum(item_value_units) filter (where invoice_before_po), 0) as invoice_before_po_value_units,
    count(*) filter (where paid_before_goods_receipt) as n_paid_before_goods_receipt,
    avg(paid_before_goods_receipt::int)
        filter (where needs_goods_receipt and first_cleared_at is not null) as paid_before_goods_receipt_rate,
    count(*) filter (where has_rework) as n_rework,
    avg(has_rework::int) as rework_rate,
    count(*) filter (where has_sod_conflict) as n_sod_conflict_items,
    median(days_po_to_first_payment) as median_days_po_to_payment,
    quantile_cont(days_po_to_first_payment, 0.9) as p90_days_po_to_payment,
    median(days_invoice_to_payment) as median_days_invoice_to_payment
{% endmacro %}
