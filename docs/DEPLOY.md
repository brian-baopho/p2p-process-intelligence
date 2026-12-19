# Put the dashboard online (Streamlit Community Cloud, free)

Live: https://p2p-process-intelligence.streamlit.app (deployed 19 Dec 2026 from `main`).

The app only reads `reports/metrics.json` and `reports/app_data/*.parquet`, which are in the
repository, so it needs no database, no secrets and no download.

1. The repository must be public (Settings → Danger Zone → Change visibility).
2. Open share.streamlit.io and sign in with your GitHub account.
3. Click **Create app** → **Deploy a public app from GitHub**.
4. Repository `brian-baopho/p2p-process-intelligence`, branch `main`,
   main file path `app/streamlit_app.py`.
5. Under **Advanced settings**, choose Python 3.12. No secrets.
6. Pick a short app URL, for example `p2p-process-intelligence`, and click **Deploy**.
7. When it runs, put the URL in the README (top section) and in the repository's
   *About → Website* field, then take a screenshot for `docs/img/dashboard.jpg`.

If the app ever shows old numbers, rerun `make all` locally, commit `reports/`, and push:
Streamlit redeploys on every push to `main`.
