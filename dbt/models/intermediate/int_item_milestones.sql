-- Key timestamps and counts per purchase order item.
with e as (
    select ev.*, coalesce(cat.is_rework, false) as is_rework
    from {{ ref('stg_events') }} ev
    left join {{ ref('activity_catalog') }} cat using (activity)
)

select
    case_id,
    count(*) as n_events,
    min(event_ts) filter (where activity = 'Create Purchase Order Item') as po_created_at,
    min(event_ts) filter (where activity = 'Create Purchase Requisition Item') as requisition_at,
    min(event_ts) filter (where activity = 'Vendor creates invoice') as first_vendor_invoice_at,
    min(event_ts) filter (where activity = 'Record Invoice Receipt') as first_invoice_booked_at,
    min(event_ts) filter (where activity = 'Record Goods Receipt') as first_goods_receipt_at,
    min(event_ts) filter (where activity = 'Clear Invoice') as first_cleared_at,
    max(event_ts) filter (where activity = 'Clear Invoice') as last_cleared_at,
    count(*) filter (where activity = 'Record Goods Receipt') as n_goods_receipts,
    count(*) filter (where activity = 'Record Invoice Receipt') as n_invoices,
    count(*) filter (where activity = 'Clear Invoice') as n_clearings,
    count(*) filter (where is_rework) as n_rework_events,
    count(*) filter (where activity = 'Change Price') as n_price_changes,
    count(*) filter (where activity = 'Change Quantity') as n_quantity_changes,
    count(*) filter (where activity = 'Remove Payment Block') as n_payment_block_releases,
    bool_or(is_implausible_date) as has_implausible_date,
    -- The log's "Cumulative net worth (EUR)" carries the item's value on every event.
    -- Values are anonymised with a fixed scale factor, so ratios hold but they are not euros.
    max(value_units) filter (where activity = 'Create Purchase Order Item') as item_value_units
from e
group by case_id
