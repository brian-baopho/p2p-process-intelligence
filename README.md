# P2P Process Intelligence

On paper, every purchase runs in a straight line: order, goods, invoice, payment.
**In reality, one in five gets out of line.** This app shows where that happens, why, and what
would bring the most purchases back.

[![The app in 23 seconds. A quarter of a million dots run in a line from order to payment, and one in five leaves it in colour. The dots gather by spend area, then by waiting time, and return to the line when three measures are switched on. Somebody asks which vendors cause the most trouble, and the dots answer.](docs/img/app.webp)](https://p2p-intelligence.cloud.run/)

**[Open the app](https://p2p-intelligence.cloud.run/)** · **[Auf Deutsch öffnen](https://p2p-intelligence.cloud.run/?lang=de)** · [Kurzfassung auf Deutsch](#kurzfassung)

Each dot is one of 251,646 items that a paint company really ordered. An item is out of line when
it was corrected after ordering, invoiced before the order existed, paid before the goods arrived,
or when one person did two steps that belong in different hands. The event log is
[public research data](#the-data-and-its-limits); the pipeline, the definitions, the analysis and
the app are what this project adds. The app speaks English and German, works on a phone and needs
no account.

**Made by Pho Duc Gia Bao**, M.Sc. International Information Systems at FAU Erlangen-Nürnberg.
I am looking for a working student job in data analysis, BI, purchasing and supply chain, or ERP,
available now for up to 20 hours a week:
[LinkedIn](https://www.linkedin.com/in/brian-baopho/) · [brian.baopho@gmail.com](mailto:brian.baopho@gmail.com)

[![CI](https://github.com/brian-baopho/p2p-process-intelligence/actions/workflows/ci.yml/badge.svg)](https://github.com/brian-baopho/p2p-process-intelligence/actions/workflows/ci.yml)
[![Reproduce](https://github.com/brian-baopho/p2p-process-intelligence/actions/workflows/reproduce.yml/badge.svg)](https://github.com/brian-baopho/p2p-process-intelligence/actions/workflows/reproduce.yml)

## What the data says

| | |
|---|---|
| **What goes wrong?** | Something does with 20.5% of the items. 43,185 were corrected after ordering. With 9,473, one person did two steps that belong in different hands. 3,619 were invoiced before the order existed, which is 4.2% of the order value. 655 were paid before the goods arrived. |
| **Where?** | In the spend area Trading & End Products it is 44.1% of the items, everywhere else 18.3%. |
| **Why?** | The longer the goods take, the more often an order is corrected: 7.7% of the items delivered within a week, 41.9% after ten to thirteen weeks. Most corrections come while the goods are still on their way: 23,926 of 32,277. The log does not say why somebody changed an order, so the app calls its explanation a guess. |
| **What to do first?** | Two pairs of eyes on every purchase, and clearer orders with seven vendors, would bring 10,053 of 51,696 items back in line, if the changes work every time. |

Corrections cost the most time where they pile up: in Trading & End Products a corrected item takes
104 days from order to payment, any other 57. In Packaging, Sales and Additives the gap is three
days at most.

## Four things to try

1. **Ask in your own words**, in English or German. For example: *Why is rework so high in Trading
   & End Products, and what would happen if we fixed it?*
2. **Tap a number.** You see how it is defined, the SQL and DAX that compute it, the SAP fields
   it would come from, and the raw rows.
3. **Switch a measure off** under *What to do*, or add one of your own, and watch the items leave
   the line and return to it.
4. **Drop in an export of your own**, CSV or Excel: an event log, a list with one row per item, or
   the purchase order history from SAP (EKBE), with English or German column titles. The file
   never leaves the browser. There are [three samples](web/public/samples) to start with.

## How a number gets on the screen

```mermaid
flowchart LR
    A["Event log, 730 MB<br/>1,595,923 steps"] -->|"Python"| B["Parquet"]
    B -->|"dbt + DuckDB<br/>45 data tests"| C["fct_items<br/>fct_events"]
    C --> M["reports/metrics.json"]
    C -->|"packed"| P["251,646 items<br/>2.3 MB"]
    P --> W["Browser: counts, what-if,<br/>answers, dots"]
    W -.->|"the SQL the app shows<br/>is run here in the tests"| C
    C --> X["Power BI star schema"]
```

| Worth a look | Where |
|---|---|
| **One description per number.** The app counts it, writes it as SQL and DAX, and puts it into words. A test runs the SQL in DuckDB, for every measure, every kind of filter and the what-ifs, and compares the results. The DAX is not run automatically; a test only checks that its columns exist. | [`query.ts`](web/src/engine/query.ts), [`sql.ts`](web/src/engine/sql.ts), [`test_sql_trace.py`](tests/test_sql_trace.py) |
| **Every item in the browser.** Filters and what-ifs need no server, and the first screen needs 19 KB of data. | [`itempack.py`](src/p2p/itempack.py), [`items.ts`](web/src/data/items.ts) |
| **What-if, item by item.** An item only counts as saved when none of its problems is left, so measures can be combined. | [`whatif.ts`](web/src/engine/whatif.ts) |
| **Questions.** Rules understand the usual ones in both languages, on the visitor's device. Where the server has a key for it and the visitor agrees, a language model (Gemma 4) reads unusual ones and decides what to count. It never supplies a number. | [`question/`](web/src/question), [`prompt.ts`](web/src/ai/prompt.ts) |
| **A quarter of a million dots.** WebGL 2 without a library, and the same picture drawn by the processor where there is no graphics card. | [`crowd/`](web/src/crowd) |
| **Unknown files.** The app finds out what each column means and asks only when it cannot tell. The whole log as one CSV (142 MB, 1.6 million rows) opens in about four seconds and gives the same counts. | [`file/`](web/src/file) |

The dbt models are described in [`docs/architecture.md`](docs/architecture.md), every measure in
[`docs/METRICS.md`](docs/METRICS.md), with three worked examples, and the reasons for larger choices
in [`docs/decisions`](docs/decisions).

## Run it

Python 3.11 or newer, Node 22.18 or newer; macOS, Linux or WSL.

```bash
python -m venv .venv && . .venv/bin/activate
make install
make web        # this app on http://localhost:5173, the data is in the repository
make demo       # the whole pipeline on a log of 11 items, checked by hand (seconds)
make all        # the real log: download, build, test, export (about 3 minutes)
make test       # Python: pipeline, KPIs, SQL behind the numbers, numbers in this file
make web-test   # app: types, unit tests, build, browser and accessibility tests
```

A [workflow](.github/workflows/reproduce.yml) downloads the original log, builds everything again
and fails if a single number differs. [`docs/DEPLOY.md`](docs/DEPLOY.md) shows how the app gets
on Google Cloud Run in Frankfurt.

## The data and its limits

van Dongen, B. F. (2019). *BPI Challenge 2019*. 4TU.ResearchData.
[doi:10.4121/uuid:d06aff4b-79f0-45e6-8ec8-e19730c248f1](https://doi.org/10.4121/uuid:d06aff4b-79f0-45e6-8ec8-e19730c248f1),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

* Names are anonymised and amounts are multiplied by an unknown factor. Shares of the order value are
  real, but the amounts are not euros, so there is no figure for money saved.
* Contracts, prices per unit, payment terms and promised delivery dates are not in the log.
  Part of the wait for a payment may simply be agreed.
* 88 items with impossible dates, such as 1948, are left out
  ([decision 0004](docs/decisions/0004-implausible-dates.md)).
* A pattern is not proof. What the app only suspects, it marks as a guess.

## Also in this repository

* The first version, a [Streamlit dashboard](https://p2p-process-intelligence.streamlit.app) with
  five pages ([`app/`](app)), is still online.
* [Findings with charts](analysis/insights.md), written by the code from the same numbers.
* A star schema and a [guide](powerbi/README.md) for a management report in Power BI.
* An [MCP server](docs/decisions/0008-governed-tools-and-mcp.md) with eleven read-only tools, so
  that an assistant can ask for the KPIs without touching the raw data (`make mcp`).

## Kurzfassung

Auf dem Papier läuft jeder Einkauf in gerader Linie: Bestellung, Ware, Rechnung, Zahlung. In
Wirklichkeit tanzt jeder fünfte aus der Reihe. Die App zeigt an 251.646 echten Bestellpositionen
eines Farbenherstellers, wo das passiert, woran es liegt und was am meisten helfen würde.

* **Was:** 43.185 Positionen wurden nachträglich korrigiert. Bei 9.473 hat eine Person zwei
  Schritte erledigt, die in verschiedene Hände gehören (Funktionstrennung). 4,2 % des Bestellwerts
  waren schon berechnet, bevor es die Bestellung gab.
* **Wo:** In der Warengruppe Trading & End Products geht bei 44,1 % der Positionen etwas schief,
  sonst bei 18,3 %.
* **Warum:** Je länger die Ware braucht, desto öfter wird eine Bestellung korrigiert: 7,7 % bei
  Lieferung innerhalb einer Woche, 41,9 % nach zehn bis dreizehn Wochen.
* **Was zuerst:** Das Vier-Augen-Prinzip und klarere Bestellungen bei sieben Lieferanten brächten
  10.053 Positionen zurück in die Reihe, wenn es jedes Mal greift.

Die App beantwortet Fragen auf Deutsch und Englisch, führt jede Zahl bis auf die Rohdaten zurück
und liest auch eigene Exporte (CSV, Excel, Bestellentwicklung aus SAP), ohne sie irgendwohin zu
schicken. [Auf Deutsch öffnen](https://p2p-intelligence.cloud.run/?lang=de)

Ich suche eine Werkstudentenstelle in Datenanalyse, BI, Einkauf und Supply Chain oder ERP, ab
sofort und bis zu 20 Stunden pro Woche.

---

Code: [MIT](LICENSE). Data: CC BY 4.0, see above.
