# Put the apps online

## Web app (version 2) on Google Cloud Run, Frankfurt

One small container serves the app from `europe-west3` (Frankfurt). It scales to
zero when nobody visits, so a portfolio site should cost little or nothing. A Google Cloud
project with billing enabled is needed.

```bash
gcloud run deploy p2p --source web --region europe-west3 --allow-unauthenticated --max-instances 2 --memory 256Mi
```

The command prints the address. Put it in the README and in the repository's *About → Website*
field.

**Claude questions for all visitors (optional).** Without a key the app hides this choice and
visitors can still use their own. To offer it, create a key in a workspace that has its own
monthly spending limit, store it as the secret `anthropic-key` in Secret Manager, give the
service's account the role *Secret Manager Secret Accessor*, and add it to the service:

```bash
gcloud run services update p2p --region europe-west3 --max-instances 1 --update-secrets ANTHROPIC_API_KEY=anthropic-key:latest --update-env-vars P2P_CLAUDE_MODEL=MODEL_ID,P2P_DAILY_LIMIT=100
```

`P2P_CLAUDE_MODEL` is a model id from the Anthropic model list. The daily limit is counted per
running instance and starts again after a restart, which is why this uses one instance and why
the workspace limit is the one that really protects the bill.

**Without Google Cloud (live now).** The build is static, and https://brian-baopho.github.io/p2p-process-intelligence/
runs this way. In GitHub, choose Settings → Pages → Source:
GitHub Actions, then run the workflow *Publish the web app on GitHub Pages*. Any web space that
can serve the folder `web/dist` works too.

**New data.** `make export` followed by `python -m p2p.cli web` rewrites
`web/src/data/p2p.json`; commit it and deploy again.

## Dashboard (version 1) on Streamlit Community Cloud, free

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
