# Put the apps online

## The web app on Google Cloud Run, Frankfurt

| Address | What it is |
|---|---|
| **https://p2p-intelligence.cloud.run/** ([German](https://p2p-intelligence.cloud.run/?lang=de)) | The address to share. It belongs to the Cloud Run service `p2p-process-intelligence` in `europe-west3` (Frankfurt). |
| https://p2p-process-intelligence-169729417523.europe-west3.run.app | The same service under its own address. |
| https://brian-baopho.github.io/p2p-process-intelligence/ ([German](https://brian-baopho.github.io/p2p-process-intelligence/?lang=de)) | The same app on GitHub Pages, without a server of its own. Many links point to it, so it always has to show the current version. |

The service runs on the Google Cloud Starter Tier: no billing account, one small machine
(512 MB) that sleeps when nobody visits. There is no Cloud Build and no Secret Manager on this
tier, so the app is built on your own computer and uploaded finished.

What goes online is small: the built pages (`dist`), the server (`server`) and two folders of
code it shares with the app (`src/ai`, `src/text`). The server only uses what Node.js brings
along, so nothing has to be installed there.

### 1. Build and collect the files

```bash
cd web
npm ci
npm test
npm run build

STAGE=/tmp/p2p-cloudrun
rm -rf "$STAGE" && mkdir -p "$STAGE/src"
cp package.json "$STAGE/"
cp -R dist server "$STAGE/"
cp -R src/ai src/text "$STAGE/src/"

cd "$STAGE" && node server/index.ts    # look at http://127.0.0.1:8080, stop with Ctrl+C
```

### 2. Upload it without showing it to anyone yet

Run this in the staging folder. The new version gets an address of its own; visitors still see
the old one.

```bash
gcloud alpha run deploy p2p-process-intelligence \
  --project=<PROJECT_ID> \
  --region=europe-west3 \
  --source=. \
  --no-build --run-upload --base-image=nodejs24 \
  --command=node --args=server/index.ts \
  --allow-unauthenticated \
  --max=1 --no-cpu-boost \
  --clear-labels \
  --no-traffic --tag=v4
```

The command prints an address that starts with `https://v4---p2p-process-intelligence`. Open it
on a computer and on a phone, also with an old link such as `/#vendors?vendor=vendorID_0550` at the end.

### 3. Switch over, or back to version 3

Write down the name of the version visitors see now; it is the way back:

```bash
gcloud run revisions list --service=p2p-process-intelligence \
  --project=<PROJECT_ID> --region=europe-west3
```

Then send everybody to the new one:

```bash
gcloud run services update-traffic p2p-process-intelligence \
  --project=<PROJECT_ID> --region=europe-west3 --to-latest
```

If something is wrong, send all visitors back to the name you wrote down. This takes seconds
and needs no new build:

```bash
gcloud run services update-traffic p2p-process-intelligence \
  --project=<PROJECT_ID> --region=europe-west3 --to-revisions=<REVISION>=100
```

### 4. Switch the language model on (optional, free)

Without this step the app answers every question on the visitor's device and never mentions a
model. With it, questions the app does not know go to Gemma 4 at Cloudflare, if the visitor
agrees. Cloudflare gives every account 10,000 free "neurons" a day, enough for about 500
questions. No payment method is needed; when the allowance is used up, the app says so and
carries on by itself.

1. In the Cloudflare dashboard, create an API token from the template *Workers AI*; it may read
   and run models and nothing else. Copy the account ID as well.
2. Write both into a file outside the repository, `p2p-env.yaml`:

   ```yaml
   CLOUDFLARE_ACCOUNT_ID: "..."
   CLOUDFLARE_API_TOKEN: "..."
   ```

3. Hand it to the service and delete the file. A file keeps the token out of the history of the
   command line:

   ```bash
   gcloud run services update p2p-process-intelligence \
     --project=<PROJECT_ID> --region=europe-west3 --env-vars-file=p2p-env.yaml
   rm p2p-env.yaml
   ```

The token is then a setting of the service: everybody with access to the Google Cloud project
can read it, visitors cannot. It can do nothing but ask the model. Without a payment method the
worst that can happen is that the free allowance of a day is gone. The server lets one visitor
ask 12 times a minute and all together 900 times a day; `P2P_DAILY_LIMIT` changes the second
number, and 0 switches the model off.

### A project with billing

Cloud Build can build `web/Dockerfile` there:

```bash
gcloud run deploy p2p-process-intelligence --project=<PROJECT_ID> --source=web \
  --region=europe-west3 --allow-unauthenticated --max-instances=1 --memory=256Mi
```

### After a change of the data

`make all` followed by `make pack` writes the packed items to `web/src/pack` and the sample
files to `web/public/samples`. Run the tests, commit the files and deploy again.

### GitHub Pages

The app also runs without the server, from any web space that can serve `web/dist`; only the
language model is missing there. The workflow *Publish the web app on GitHub Pages* is started by
hand after every new version (Actions, this workflow, **Run workflow**). Links to version 2 and 3,
with their filters, lead to the matching page.

## The dashboard (version 1) on Streamlit Community Cloud

Live: https://p2p-process-intelligence.streamlit.app

It only reads `app/`, `requirements.txt`, `reports/metrics.json` and `reports/app_data/` on
`main`, so it needs no database and no secrets. Streamlit deploys it again on every push to
`main`. To set it up anew: share.streamlit.io, **Create app**, **Deploy a public app from
GitHub**, repository `brian-baopho/p2p-process-intelligence`, branch `main`, file
`app/streamlit_app.py`, Python 3.12.
