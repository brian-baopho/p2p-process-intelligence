# 0005: Segregation of duties counts named people only

**Context.** Resources are `user_xxx` (people), `batch_xx` (automated jobs) or `NONE`.
A batch job creating an order and posting its goods receipt is an interface, not a person
bypassing a control.

**Decision.** A conflict is the same `user_` resource doing both activities of a rule on the
same item. Four rules: order and receive, order and approve (release), book invoice and
release payment block, book and clear invoice. Requisition and order by the same person is
not a conflict: in most companies the requester may create the order.

**Consequences.** 9,473 items, 73 people. Two pairs that were checked and left out because
they are normal practice: requisition + order (about 6,600 items) and price change + order creation.
