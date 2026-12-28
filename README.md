<div align="center">

# P2P Process Intelligence

On paper, every purchase runs in a straight line: order, goods, invoice, payment.<br>
**In reality, one in five gets out of line.** This app shows where, why, and what would help most.

<a href="https://p2p-intelligence.cloud.run/"><img src="docs/img/button-app.svg" height="52" alt="Open the app"></a>&nbsp;
<a href="https://p2p-intelligence.cloud.run/?lang=de"><img src="docs/img/button-de.svg" height="52" alt="Auf Deutsch öffnen"></a>&nbsp;
<a href="https://www.linkedin.com/in/brian-baopho/"><img src="docs/img/button-contact.svg" height="52" alt="Contact me on LinkedIn"></a>

<picture>
  <source type="image/avif" media="(prefers-color-scheme: dark)" srcset="docs/img/film-dark.avif">
  <source type="image/avif" srcset="docs/img/film-light.avif">
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/film-dark.webp">
  <img src="docs/img/film-light.webp" width="100%" alt="The app in 37 seconds. A quarter of a million dots run in a line from order to payment, and one in five leaves it in colour. The dots gather by spend area, then by waiting time, and return to the line when three measures are switched on. Somebody asks which vendors cause the most trouble, and the dots answer. Then they walk the process map and settle into the dashboard.">
</picture>

<sub>Everything in this film is the app itself. Each dot is one real purchase.</sub>

[![CI](https://github.com/brian-baopho/p2p-process-intelligence/actions/workflows/ci.yml/badge.svg)](https://github.com/brian-baopho/p2p-process-intelligence/actions/workflows/ci.yml)
[![Reproduce](https://github.com/brian-baopho/p2p-process-intelligence/actions/workflows/reproduce.yml/badge.svg)](https://github.com/brian-baopho/p2p-process-intelligence/actions/workflows/reproduce.yml)

[What the data says](#what-the-data-says) · [Look closer](#look-closer) · [Power BI](#the-same-numbers-in-power-bi) · [Try it](#four-things-to-try) · [How it works](#how-a-number-gets-on-the-screen) · [Run it](#run-it) · [Data and limits](#the-data-and-its-limits) · [Kurzfassung auf Deutsch](#kurzfassung)

</div>

Each dot is one of 251,646 items that a paint company really ordered. An item is out of line when
it was corrected after ordering, invoiced before the order existed, paid before the goods arrived,
or when one person did two steps that belong in different hands. The event log is
[public research data](#the-data-and-its-limits); the pipeline, the definitions, the analysis and
the app are what this project adds. The app speaks English and German, works on a phone and needs
no account.

> **Made by Pho Duc Gia Bao**, M.Sc. International Information Systems at FAU Erlangen-Nürnberg.
> I am looking for a working student job in **data analysis, BI, purchasing and supply chain, or
> ERP**, available now for up to 20 hours a week.
> [LinkedIn](https://www.linkedin.com/in/brian-baopho/) · [brian.baopho@gmail.com](mailto:brian.baopho@gmail.com)

## What the data says

### What goes wrong?

Something does with **20.5%** of the items. 43,185 were corrected after ordering. With 9,473, one
person did two steps that belong in different hands. 3,619 were invoiced before the order existed,
which is 4.2% of the order value. 655 were paid without or before a goods
receipt.

### Where?

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/where-dark.webp">
  <img src="docs/img/where-light.webp" width="100%" alt="Towers made of dots, one for each spend area. In Trading and End Products something goes wrong with 44.1 percent of the items, in Additives with 18.5, in Packaging with 16.3 and in Sales with 14.6 percent.">
</picture>

In the spend area Trading & End Products it is **44.1%** of the items, everywhere else 18.3%.
Corrected items also take longer there: 104 days from order to payment, any other 57. Most of that
is who the vendors are: at one and the same vendor the gap is about 10 days. In Packaging, Sales and
Additives it is three days at most.

### Why?

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/why-dark.webp">
  <img src="docs/img/why-light.webp" width="100%" alt="Bars made of dots: the share of corrected items by days from order to delivery. It grows from 7.7 percent within a week to 41.9 percent after 70 to 91 days.">
</picture>

The longer the goods take, the more often an order is corrected: **7.7%** of the items delivered
within a week, **41.9%** after ten to thirteen weeks. Most corrections come while the goods are
still on their way: 23,926 of the 32,277 corrected items that were delivered. The log does not say why somebody changed an order, so the
app calls its explanation a guess.

### What to do first?

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/plan-dark.webp">
  <img src="docs/img/plan-light.webp" width="100%" alt="Three switches: two pairs of eyes on every purchase brings 5,191 items back in line, settling quantity and price before ordering 3,428, placing the order before the invoice comes 1,190. Beside them the dots that return to the line, in green.">
</picture>

Two pairs of eyes on every purchase, and clearer orders with seven vendors, would bring **10,053 of
51,696** items back in line, if the changes work every time.

## Look closer

The story takes a minute. Behind each of its chapters are views for whoever wants to know more:

| Question | Views |
|---|---|
| **What happens?** | The process map with every road and loop, the most common of 7,415 paths, and where items wait |
| **Where?** | Spend areas, a heatmap of area and invoice check, the months, all vendors, and a profile for each of them |
| **Why?** | Waiting and rework, what gets changed, blocked payments, segregation of duties |
| **What to do?** | Measures to switch on and off, which vendors to call and what to ask them, and an action plan to copy, print or send |

One filter holds everywhere. Pick a spend area, a vendor or a few months, and every picture, number
and headline follows within a tenth of a second. The link in the address bar keeps the choice, so a
view can be sent to a colleague.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/map-dark.webp">
  <img src="docs/img/map-light.webp" width="100%" alt="The process map made of dots. Items flow from order to goods, invoice and payment; pink roads lead to changed quantities, changed prices and deleted items.">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/board-dark.webp">
  <img src="docs/img/board-light.webp" width="100%" alt="The dashboard: key figures with their trend, problems by month, vendors by size and problem rate, a heatmap of spend areas, and what gets changed. Everything is drawn with the same dots.">
</picture>

## The same numbers in Power BI

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/powerbi-dark.webp">
  <img src="docs/img/powerbi-light.webp" width="100%" alt="The star schema of the Power BI model, drawn with dots: the items in the middle, the steps and the conflicts of duties beside them, and the tables for months, vendors, spend areas and rules around them.">
</picture>

[`powerbi/`](powerbi) holds a finished project: a star schema, 31 measures in DAX and a report with
five pages in the colours of the app. It opens in Power BI Desktop and loads its data from this
repository, so there is nothing to connect. One of its pages compares the measures with the official
numbers of the pipeline. The app shows the model and the DAX, and offers the project as a download.
Tests calculate the measures outside Power BI, in DuckDB, and compare them with the official
numbers. What they cannot test is Microsoft's own engine and how the pages look in Power BI Desktop.
[How to open it](powerbi/README.md)

## Four things to try

<table>
<tr>
<td width="33%" valign="top"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/ask-dark.webp">
  <img src="docs/img/ask-light.webp" width="100%" alt="A phone: the question what helps more, less rework in Packaging or in Sales, and the answer in a sentence with a picture.">
</picture></td>
<td width="33%" valign="top"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/number-dark.webp">
  <img src="docs/img/number-light.webp" width="100%" alt="A phone: the number 44.1 percent, opened. Its definition, the count behind it and the first items.">
</picture></td>
<td width="33%" valign="top"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/file-dark.webp">
  <img src="docs/img/file-light.webp" width="100%" alt="A phone: a purchase order history from SAP, opened in the app.">
</picture></td>
</tr>
<tr>
<td valign="top"><b>Ask</b> in your own words, in English or German.</td>
<td valign="top"><b>Tap a number</b> to see what is behind it.</td>
<td valign="top"><b>Open a file</b> of your own. It never leaves the browser.</td>
</tr>
</table>

1. **Ask.** For example: *What helps more, less rework in Packaging or in Sales?* Or: *Why is rework
   so high in Trading & End Products?*
2. **Tap a number.** You see how it is defined, the raw rows, the SQL and DAX that compute it, and
   the SAP fields it would come from.
3. **Open a file.** CSV or Excel: an event log, a list with one row per item, or the purchase order
   history from SAP (EKBE), with English or German column titles. There are
   [three samples](web/public/samples) to start with.
4. **Switch a measure off** under *What to do*, or add one of your own, and watch the items leave
   the line and return to it.

## How a number gets on the screen

```mermaid
flowchart LR
    A["Event log, 730 MB<br/>1,595,923 steps"] -->|"Python"| B["Parquet"]
    B -->|"dbt + DuckDB<br/>45 data tests"| C["fct_items<br/>fct_events"]
    C --> M["reports/metrics.json"]
    C -->|"packed"| P["251,646 items<br/>loaded in parts"]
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


**Built with** Python, DuckDB, dbt and SQL for the data; TypeScript, React and WebGL 2 for the app;
Node.js, Docker and Google Cloud Run in Frankfurt to serve it; GitHub Actions to check it.

**Checked by** 45 data tests, more than 500 unit tests, and browsers that open every screen in both
languages, on desktop and phone, in the engines of Chrome, Firefox and Safari, including
accessibility. On a simulated mid-range phone with slow
4G, the first words appear after 0.7 seconds.

**Read on:** the dbt models in [`docs/architecture.md`](docs/architecture.md), every measure with
three worked examples in [`docs/METRICS.md`](docs/METRICS.md), and the reasons for larger choices in
[`docs/decisions`](docs/decisions).

## Run it

Python 3.11 or newer, Node 22.18 or newer; macOS, Linux or WSL.

```bash
python -m venv .venv && . .venv/bin/activate
make install
make web        # this app on http://localhost:5173, the data is in the repository
make demo       # the whole pipeline on a log of 11 items, checked by hand (seconds)
make all        # the real log: download, build, test, export (about 3 minutes)
make test       # Python: pipeline, KPIs, SQL, numbers in this file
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

Wer mehr wissen will, findet dahinter die Prozesskarte, Wartezeiten, eine Heatmap, Profile aller
Lieferanten, ein Dashboard und einen Maßnahmenplan zum Kopieren. Ein Filter gilt überall. Dieselben
Zahlen gibt es als fertiges [Power-BI-Projekt](powerbi) mit 31 Kennzahlen in DAX und fünf Seiten.

Die App beantwortet Fragen auf Deutsch und Englisch, führt jede Zahl bis auf die Rohdaten zurück
und liest auch eigene Exporte (CSV, Excel, Bestellentwicklung aus SAP), ohne sie irgendwohin zu
schicken. [Auf Deutsch öffnen](https://p2p-intelligence.cloud.run/?lang=de)

Ich suche eine Werkstudentenstelle in Datenanalyse, BI, Einkauf und Supply Chain oder ERP, ab
sofort und bis zu 20 Stunden pro Woche.

---

Code: [MIT](LICENSE). The event log is not part of this licence: it is CC BY 4.0, see above.
