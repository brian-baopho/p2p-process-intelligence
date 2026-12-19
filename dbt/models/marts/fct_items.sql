-- One row per purchase order item with every flag the KPIs need.
-- This is the main table for the Streamlit app and for Power BI.
with items as (select * from {{ ref('stg_items') }}),
     m as (select * from {{ ref('int_item_milestones') }}),
     v as (select * from {{ ref('int_item_variants') }}),
     sod as (
        select case_id, count(distinct rule_id) as n_sod_rules
        from {{ ref('int_sod_conflicts') }}
        group by case_id
     ),

flags as (
    select
        items.*,
        m.* exclude (case_id),
        v.variant_id,
        v.variant,
        v.n_steps,
        coalesce(sod.n_sod_rules, 0) as n_sod_rules,
        not m.has_implausible_date as in_scope,
        items.expects_invoice and m.first_cleared_at is not null as is_completed,
        coalesce(m.first_vendor_invoice_at < m.po_created_at, false) as invoice_before_po,
        items.needs_goods_receipt
            and m.first_cleared_at is not null
            and (m.first_goods_receipt_at is null
                 or m.first_cleared_at < m.first_goods_receipt_at) as paid_before_goods_receipt,
        m.n_rework_events > 0 as has_rework,
        coalesce(sod.n_sod_rules, 0) > 0 as has_sod_conflict
    from items
    join m using (case_id)
    join v using (case_id)
    left join sod using (case_id)
)

select
    *,
    is_completed
        and not has_rework
        and not invoice_before_po
        and not paid_before_goods_receipt
        and not has_sod_conflict as is_clean,
    case when is_completed
        then date_diff('second', po_created_at, first_cleared_at) / 86400.0
    end as days_po_to_first_payment,
    case when first_invoice_booked_at is not null and first_cleared_at >= first_invoice_booked_at
        then date_diff('second', first_invoice_booked_at, first_cleared_at) / 86400.0
    end as days_invoice_to_payment,
    case when invoice_before_po
        then date_diff('second', first_vendor_invoice_at, po_created_at) / 86400.0
    end as days_invoice_before_po,
    date_trunc('month', po_created_at)::date as po_month
from flags
