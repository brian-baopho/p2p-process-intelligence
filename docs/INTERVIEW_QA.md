# Interview questions and model answers

Practise out loud. Short answers first; add detail only if they ask.

**1. Tell me about this project in 60 seconds.**
I analysed a real purchase-to-pay event log from a multinational coatings company, 1.6
million ERP events, to answer the process owner's compliance questions. I built a pipeline
in Python, dbt and DuckDB with tested KPIs. Three findings: 4.2% of order value was invoiced
before the order existed, and ten vendors cause 57% of those cases; 9,473 items had a
segregation-of-duties conflict; rework adds a median 14 days to payment. The numbers come
from code and are checked by tests.

**2. Why process mining instead of a normal dashboard?**
A dashboard shows totals per step. Process mining shows the order of steps per item, so I can
see an invoice that came before the order, or a payment before the goods receipt. Those are
ordering problems; a sum per step cannot see them.

**3. What is a case in this log, and why does it matter?**
A purchase order item, not the whole order. 76,349 orders have 251,734 items, and each item
can follow a different flow (3-way, 2-way, consignment). Counting per order would mix flows.

**4. How do you know your SoD check is correct?**
Three ways. A hand-made fixture with one conflict, one batch-user case that must not count,
and clean cases; pytest compares the result with my hand calculation. Second, the rules are a
seed table that a controller can read. Third, I checked candidate pairs in the real data and
left out normal practice, like a requester creating their own order.

**5. What surprised you in the data?**
`Change Approval for Purchase Order` appeared in 100% of 2-way items. My first rule called it
rework, which made every 2-way item look broken. It is the normal approval step for framework
orders, so I changed the rule and wrote down why.

**6. How did you handle bad data?**
Some events are dated 1948 or 2020. Items with dates outside the extraction window are kept
but excluded from KPIs, and the 88 excluded items are reported, so nothing is hidden.

**7. The amounts: are they euros?**
No. The data owner multiplied all amounts by a fixed factor. Shares are real, so I report
"4.2% of order value", never an absolute euro figure.

**8. Why dbt?**
Layered SQL models with tests, documentation and lineage. KPI definitions live in one macro, so
the same KPI cannot mean two things. It is also how analytics teams work in industry.

**9. How long does it take to rebuild everything?**
Download aside, about a minute: ingest about 35 seconds, dbt build with 45 data tests a few seconds.

**10. What would you do differently with real SAP tables (EKKO, EKPO, EKBE, RBKP, BSEG)?**
Build the event log myself: EKKO/EKPO for order header and items, EKBE for goods receipts and
invoice history, RBKP/RSEG for invoices, BSEG/BSAK for clearing, CDHDR/CDPOS for change
documents. I would also get payment terms, so I can separate agreed waiting from real delays.

**11. Is the invoice-to-payment time a bottleneck?**
Maybe not. Median 42 days could simply be payment terms, which the log does not contain. I would
check terms before recommending automation; recommending to pay faster could cost cash.

**12. What would you recommend first?**
Talk to the top ten vendors with after-the-fact invoices: framework agreements or catalogues
would remove most of those cases. And review the few users who hold most SoD conflicts.

**13. What would you do next with more time?**
Validate the rework catalogue with a buyer from the business, add a data contract on the source
extract and run the pipeline on a schedule, so the dashboard refreshes without manual steps.

**14. How would you stop an AI assistant from inventing numbers? (milestone 5)**
It may only call read-only, tested queries over the KPI tables, must show the query it used,
and is evaluated against a fixed set of questions with known answers in CI.

**15. How does this relate to our company?**
(Prepare per company.) Example for Siemens procurement: the same P2P controls exist in SAP;
this shows I can turn ERP data into compliance and efficiency findings and explain them.

**16. How did you build the vendor risk score, and what are its limits?**
Three signals the log really contains: invoices before the order (50%), rework (30%) and
lifted payment blocks (20%), each rescaled from the lowest to the highest vendor. Only vendors
with at least 30 invoiced items are scored. It ranks vendors for a conversation; it does not
prove a vendor is bad, and the weights are a judgement that a procurement team should agree.

**17. Why no savings figure?**
I checked: the value field does not change when a price is changed, so a price variance would
be invented. I prefer no number to a wrong one.

**18. How do you stop a join from double-counting value?**
I write down the grain before the SQL. One row of `fct_items` is one order item, but an item can
have dozens of events, twelve goods receipts for a rent contract, for example. If I joined events
to items and summed the item value, every event would repeat it. So value is only summed on the
item table, and a dbt test checks that no item is lost or duplicated by a join.

**19. How would you take this into a real company?**
First agree the KPI definitions with purchasing, goods receipt and accounts payable. Then build
the event log from SAP tables, add payment terms and contracts, reconcile one closed month
against finance, and pilot with one spend area and one responsible buyer before scaling.

**20. How do filters work without shipping item-level data?**
The app reads an additive cube: counts and sums per flow, spend area and month. Any filter adds
up cells and divides afterwards, sum of numerators over sum of denominators, never an average of
rates. A test checks that the unfiltered cube equals the headline KPIs exactly.

**21. Your month chart stops showing rates at the end. Why?**
The log ends in early 2019, so items ordered in the last months had no time to be paid or
reworked. Their numbers look better than they will end up. I mark a month as open when its paid
share is below 0.9 times the median month's, show it hatched, and offer a switch that leaves the
open months out of every filtered number (ADR 0007).

**22. How do you find which team to talk to first about an issue?**
Not by raw counts, which just point at the biggest segment. For each segment I compute the cases
expected at the overall rate and show the excess: observed minus expected. The excess adds up to
zero, so the positive segments are exactly where the extra cases come from.

**23. How would you let an AI assistant answer KPI questions safely?**
Not by letting it write SQL. It gets read-only tools over MCP that call the same tested KPI core
as the dashboard, return only aggregates and shares of value, and carry their caveats. A test
checks the tools against the exported metrics and that none returns item-level data (ADR 0008).

## Auf Deutsch (kurz)

**Erzählen Sie uns kurz von Ihrem Projekt.**
Ich habe einen echten Purchase-to-Pay-Prozess mit 1,6 Millionen ERP-Ereignissen analysiert.
Mit Python, SQL und dbt habe ich Kennzahlen zu Compliance und Durchlaufzeit gebaut. Ein
Ergebnis: Zehn Lieferanten verursachen 57 % der Rechnungen, die vor der Bestellung kamen.

**Was ist Funktionstrennung?**
Dass eine Person nicht zwei kritische Schritte allein macht, zum Beispiel bestellen und den
Wareneingang buchen.

**Warum haben Sie DuckDB und dbt gewählt?**
DuckDB läuft ohne Server und liest Parquet direkt. Mit dbt sind die SQL-Modelle in Schichten
aufgebaut, getestet und dokumentiert. So arbeiten auch Analytics-Teams in Unternehmen.

**Was war die größte Überraschung in den Daten?**
Ein Schritt, den ich für Nacharbeit hielt, kommt bei allen 2-Wege-Positionen vor. Es ist der
normale Freigabeschritt. Ich habe die Regel geändert und die Entscheidung dokumentiert.

**Wie würden Sie das Projekt in einem Industrieunternehmen weiterentwickeln?**
Zuerst die Kennzahlen mit Einkauf, Wareneingang und Kreditorenbuchhaltung abstimmen. Dann das
Event-Log aus SAP-Tabellen aufbauen, Zahlungsbedingungen ergänzen und mit einem Pilotbereich starten.
