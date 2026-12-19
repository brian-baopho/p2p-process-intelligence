-- One row per purchase order item (a "case" in process-mining terms).
select
    case_id,
    po_id,
    item_no,
    item_type,
    gr_based_iv,
    goods_receipt,
    item_category,
    case item_category
        when '3-way match, invoice after GR' then '3-way, invoice after GR'
        when '3-way match, invoice before GR' then '3-way, invoice before GR'
        when '2-way match' then '2-way'
        else item_category
    end as flow,
    item_category like '3-way%' as needs_goods_receipt,
    item_category <> 'Consignment' as expects_invoice,
    company_id,
    vendor_id,
    vendor_name,
    spend_class,
    spend_area,
    sub_spend_area,
    document_type,
    doc_category,
    source_system
from {{ source('raw', 'items') }}
