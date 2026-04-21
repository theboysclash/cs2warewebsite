# Deploying cs2ware

This project has three pieces. They deploy separately:

| piece      | where it goes                       | why                                       |
|------------|-------------------------------------|-------------------------------------------|
| frontend   | **Vercel** (static)                 | fast, free, auto-SSL                      |
| backend    | **Render.com** (docker + disk)      | needs persistent SQLite + always-on Node  |
| loader     | compile locally, host the `.exe`    | Windows binary, embedded API URL          |

> Vercel cannot host the backend directly: it's serverless-only and the
> SQLite file would be wiped between requests. The split below is the
> cheapest working setup (Vercel free + Render free tier).

---

## 1. Push this folder to GitHub

```powershell
cd C:\Users\evanb\Downloads\cs2ware_platform
git init
git add .
git commit -m "initial commit"
git branch -M main
git remote add origin https://github.com/<you>/cs2ware.git
git push -u origin main
```

The repo root contains `render.yaml`, so Render can deploy in one click.

---

## 2. Backend → Render.com

1. Go to <https://dashboard.render.com/blueprints> → **New Blueprint Instance** → pick the repo.
2. Render reads `render.yaml` and proposes a web service called `cs2ware-api`
   with a 1 GB persistent disk mounted at `/app/data`.
3. Before deploying, fill in the two env vars marked **"Set in dashboard"**:
   - `ADMIN_BOOTSTRAP_PASSWORD` — your admin login password
   - `ALLOWED_ORIGINS` — leave blank for now, fill in after Vercel gives you a URL
4. Click **Apply**. First build takes ~3 min.
5. Grab the public URL (e.g. `https://cs2ware-api.onrender.com`) — you'll need it for Vercel and the loader.

**Verify**: open `https://<your-api>.onrender.com/api/health` → `{"ok":true,...}`.

> Render free tier spins down after 15 min idle and cold-starts in ~30 s.
> Upgrade to the **Starter** plan ($7/mo) to keep it warm if you sell keys often.

---

## 3. Frontend → Vercel

1. Go to <https://vercel.com/new> → import the same GitHub repo.
2. **Root Directory**: set to `frontend`.
3. Framework will auto-detect as **Vite**. `vercel.json` handles SPA rewrites.
4. Add environment variable:
   ```
   VITE_API_URL = https://cs2ware-api.onrender.com
   ```
   (no trailing slash, use your real Render URL)
5. Click **Deploy**. ~30 s later Vercel gives you a URL like `https://cs2ware-xxx.vercel.app`.

**Now circle back to Render**: open your service → Environment → set
`ALLOWED_ORIGINS` to `https://cs2ware-xxx.vercel.app` (plus your custom domain
if you add one, comma-separated). Redeploy. The frontend can now call the API.

---

## 4. Loader

The loader is a Windows binary. It has the API host baked in at compile
time, so rebuild it pointing at Render:

```powershell
cd C:\Users\evanb\Downloads\cs2ware_platform\loader
.\build-prod.bat cs2ware-api.onrender.com
```

This produces `loader\out\cs2ware_loader.exe` that talks to your live API
over HTTPS, and also copies it into `backend\public\download\`. Render
serves that folder at `/download/cs2ware_loader.exe`, so the dashboard's
**"download loader"** button works out of the box.

If you want the loader available without a logged-in user, just share
the direct URL: `https://cs2ware-api.onrender.com/download/cs2ware_loader.exe`.

---

## 5. Cheat binary

The loader looks for `cs2ware_external.exe` **next to itself**. It never
downloads the cheat from the backend. So:

- Ship the `.exe` to customers however you like (email, discord DM, a
  separate private drop).
- **Do not** put `cs2ware_external.exe` in `backend/public/download/` —
  that folder is publicly served.

---

## 6. Custom domain (optional)

**Vercel (frontend)**: Project → Settings → Domains → add `cs2ware.com`,
follow the DNS instructions. Then update `ALLOWED_ORIGINS` on Render to
include the new domain.

**Render (backend)**: Service → Settings → Custom Domains → add
`api.cs2ware.com`. Then rebuild the loader with the new host:
```powershell
.\build-prod.bat api.cs2ware.com
```
and update `VITE_API_URL` on Vercel.

---

## 7. First admin login

Once the API is live:

1. Open your Vercel URL
2. Log in with `admin` / the password you set in `ADMIN_BOOTSTRAP_PASSWORD`
3. Go to **/admin** → change the admin password by creating a new admin
   via the db directly (todo: add a change-password UI) **or** edit
   `ADMIN_BOOTSTRAP_PASSWORD` in Render and redeploy.

---

## 8. Cash App

Confirm your tag is set on Render:
```
CASHAPP_HANDLE = diddyblud212
```
The buy flow will now deep-link customers to
`https://cash.app/$diddyblud212/<amount>`.

---

## Troubleshooting

- **`origin ... not allowed`** in the browser console → add your Vercel
  domain to `ALLOWED_ORIGINS` on Render (comma-separated, exact match incl.
  `https://`). Supports a wildcard like `*.vercel.app` for previews.
- **API cold-starts** on Render free tier → upgrade to Starter, or set up
  a cron-job.org ping every 10 min against `/api/health`.
- **DB resets** → you forgot to mount the disk at `/app/data`. Check
  Render → Service → Disks. The blueprint does this automatically.
- **Loader says "offline"** → check:
  - API is reachable: open `/api/health` in the browser
  - Loader was rebuilt with the right host (`build-prod.bat`)
  - Windows firewall isn't blocking the loader
