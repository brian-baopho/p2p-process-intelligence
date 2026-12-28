# Findings memo

**To:** Head of Procurement · **Data:** BPI Challenge 2019, 251,646 purchase order items in scope

## In one sentence
The process is mostly healthy (82.2% of paid items go straight through), but after-the-fact
buying is concentrated in a few vendors, segregation-of-duties conflicts are concentrated in
a few people, and corrections pile up in one spend area, where they go with long waits.

## 1. After-the-fact buying
3,619 items (1.5% of invoiced items, 4.2% of order value) have a vendor invoice dated before
the order item. The median invoice is 12 days older than the order. One vendor accounts for
34% of these items and ten vendors for 57%. 2-way framework items are worst: 58% of them.
*Recommendation:* framework agreements or catalogue ordering for the top ten vendors.

## 2. Segregation of duties
9,473 items (3.8%) and 73 people. The largest single cases: one user ordered and received on
1,320 items; one user booked invoices and lifted the payment block on 1,074 items, and also
booked and cleared invoices on 781 items.
*Recommendation:* review those users' roles first; the rules are ready to move into ERP role design.

## 3. Rework and waiting
17.2% of items are reworked; their median order-to-payment time is 87 days against 73. Most of
that gap is Trading & End Products (104 against 57 days, 44% of its items with a problem), and
most of it is vendor mix: compared vendor by vendor (20 vendors with at least 20 items of each
kind), a corrected item there takes about 10 days longer. In
Packaging, Sales and Additives it is three days at most, so rework alone does not explain it.
Among paid 3-way items with invoice before goods receipt, 28% had a payment block lifted;
those invoices took a median 52 days from booking to payment, against 38 days without. Vendor by
vendor (225 vendors) the gap is about 4 days, so the block itself is a small part of it.
*Caveat:* much of the time between invoice and payment may be agreed payment terms, which the
log does not contain. Check terms before calling this a bottleneck.

## Limits
Anonymised names and scaled amounts; one company code holds 99.6% of items, so the analysis
uses spend areas and vendors rather than subsidiaries; 88 items with impossible dates left out.
