# Put the apps online

## Web app (version 2) on Google Cloud Run, Frankfurt

Live: **https://p2p-intelligence.cloud.run/** (German: https://p2p-intelligence.cloud.run/?lang=de)

This is the address to share. It is a custom `cloud.run` URL mapped to the Cloud Run service
`p2p-process-intelligence` in `europe-west3` (Frankfurt), deployed 25 Dec 2026 on the Google Cloud
Starter Tier with no billing account attached. Two more addresses stay online:

| Address | Role |
|---|---|
| https://p2p-process-intelligence-169729417523.europe-west3.run.app | The service's own Cloud Run address, behind the custom URL |
| https://brian-baopho.github.io/p2p-process-intelligence/ | Mirror on GitHub Pages. Keep it running: links shared earlier point to it. |

### Starter Tier deployment (no billing, no Cloud Build)

Starter Tier provides a single-region sandbox (`europe-west3`) with no billing account.
Cloud Run is pre-enabled, while Cloud Build, Artifact Registry and Secret Manager are not;
services are capped at 10 per project, service-level max scale is fixed at 1 (`--max=1`),
startup CPU boost is disabled (`--no-cpu-boost`), and compute uses the tier default
(`512Mi` memory, `1 vCPU`, scale to zero).

Because Starter Tier deploys without Cloud Build, do not deploy `web/` directly:
`web/.gcloudignore` excludes `dist` and `node_modules`. Instead, build locally and stage
a clean folder outside the repository:

```bash
# 1. Install, test and build in web/ (Node.js 22.18+)
cd web
npm ci
npm test
npm run build

# 2. Copy runtime files to a clean staging folder outside the repository
STAGE=/tmp/p2p-cloudrun
rm -rf "$STAGE" && mkdir -p "$STAGE"
cp package.json package-lock.json "$STAGE/"
cp -R dist server src "$STAGE/"
cat > "$STAGE/.gcloudignore" <<'EOF'
.git/
.env*
node_modules/.cache/
.cache/
coverage/
*.map
*.d.ts
*.tsbuildinfo
EOF

# 3. Install production dependencies and verify "/" locally
cd "$STAGE"
npm ci --omit=dev --no-audit --no-fund
node server/index.ts   # check http://127.0.0.1:8080/ then stop with Ctrl+C

# 4. Deploy directly to Cloud Run in europe-west3 (no build, no secrets)
CLOUDSDK_CORE_INTERACTIVE_UX_STYLE=OFF gcloud alpha run deploy p2p-process-intelligence \
  --project=<PROJECT_ID> \
  --source . \
  --no-build \
  --base-image=nodejs24 \
  --run-upload \
  --region=europe-west3 \
  --allow-unauthenticated \
  --max=1 \
  --no-cpu-boost \
  --command=node \
  --args=server/index.ts \
  --labels=managed-by=antigravity \
  --quiet
```

The command prints the service's own `run.app` address; the custom URL above leads to the same
service. Without `ANTHROPIC_API_KEY`, the server runs as a
plain file server with security headers and hides the server-side Claude option.

### Standard billed project (optional: Dockerfile build and Claude mode)

On a standard Google Cloud project with billing enabled, Cloud Build can build `web/Dockerfile`
directly:

```bash
gcloud run deploy p2p-process-intelligence --project=<PROJECT_ID> --source web --region=europe-west3 --allow-unauthenticated --max-instances=2 --memory=256Mi --quiet
```

**Claude questions for all visitors (optional, billed project only).** Without a key the app
hides this choice and visitors can still use their own. To offer it on a billed project, create
a key in a workspace that has its own monthly spending limit, store it as the secret
`anthropic-key` in Secret Manager, give the service's account the role *Secret Manager Secret
Accessor*, and add it to the service:

```bash
gcloud run services update p2p-process-intelligence --project=<PROJECT_ID> --region=europe-west3 --max-instances=1 --update-secrets=ANTHROPIC_API_KEY=anthropic-key:latest --update-env-vars=P2P_CLAUDE_MODEL=MODEL_ID,P2P_DAILY_LIMIT=100 --quiet
```

`P2P_CLAUDE_MODEL` is a model id from the Anthropic model list. The daily limit is counted per
running instance and starts again after a restart, which is why this uses one instance and why
the workspace limit is the one that really protects the bill.

**GitHub Pages (mirror).** The build is static, and https://brian-baopho.github.io/p2p-process-intelligence/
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
7. When it runs, put the URL in the README (top section, labelled version 1), then take a
   screenshot for `docs/img/dashboard.jpg`. The repository's *About → Website* field holds the
   web app (version 2).

If the app ever shows old numbers, rerun `make all` locally, commit `reports/`, and push:
Streamlit redeploys on every push to `main`.
