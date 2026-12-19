# 0003: What counts as rework

**Context.** "Rework" means steps that would not exist if the item had gone right the first
time. The first catalogue marked every `Change ...` activity as rework.

**Finding.** With that rule, 100% of 2-way items were "reworked". Every one of the 1,044
2-way items has `Change Approval for Purchase Order`: for these framework orders it is the
normal approval step, not a correction.

**Decision.** `Change Approval for Purchase Order` is not rework. Changes to quantity, price,
delivery flag, storage location, currency, payment term, vendor and final-invoice flag,
blocks, reactivations, deletions, reversals (goods receipt, invoice, subsequent invoice),
vendor debit memos and failed or deleted SRM carts are rework. `Set/Remove Payment Block`
is not rework: in the 3-way-before-GR flow the block is the designed control.

**Consequences.** Rework rate fell from 18.3% to 17.2%. The rule is in
`dbt/seeds/activity_catalog.csv`, so a reviewer can change it in one place.
