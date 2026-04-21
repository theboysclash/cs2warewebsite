# Deploying cs2ware

This project has three pieces. They deploy separately:

| piece      | where it goes                       | why                                       |
|------------|-------------------------------------|-------------------------------------------|
| frontend   | **Vercel** (static)                 | fast, free, auto-SSL                      |
| backend    | **Fly.io** (docker + 1 GB volume)   | free tier supports persistent SQLite      |
| loader     | compile locally, host the `.exe`    | Windows binary, embedded API URL          |

> Vercel cannot host the backend directly — it's serverless-only and
> the SQLite file would be wiped. Render's free tier used to work but
> they dropped free disks in 2025. Fly's free tier still ships 3 GB of
> persistent volume storage, which is what we use.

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

## 2. Backend → Fly.io

### One-time setup

1. Install the Fly CLI (PowerShell):
   ```powershell
   iwr https://fly.io/install.ps1 -useb | iex
   ```
   Close and reopen PowerShell so `flyctl` is on your PATH.
2. Sign up + log in. A browser window opens for the signup flow:
   ```powershell
   flyctl auth signup     # new account — asks for a credit card (not charged on free tier)
   flyctl auth login      # if you already have an account
   ```

### Deploy

```powershell
cd C:\Users\evanb\Downloads\cs2ware_platform\backend
.\deploy-to-fly.bat your-admin-password-here
```

This one script does everything:
- Creates the Fly app from `fly.toml`.
- Creates a 1 GB persistent volume called `cs2ware_data`.
- Generates a random `JWT_SECRET` and stores it as a Fly secret.
- Sets your `ADMIN_BOOTSTRAP_PASSWORD`.
- Builds the Docker image on Fly's builders and deploys it.

When it finishes, it prints your URL — something like
`https://cs2ware-api.fly.dev`. Open `/api/health` to confirm you get
`{"ok":true,...}`.

> The app name `cs2ware-api` may be taken — if `flyctl launch` errors,
> edit `backend/fly.toml` and change `app = 'cs2ware-api'` to something
> unique (e.g. `app = 'cs2ware-theboysclash'`), then rerun the script.

> Fly's free tier auto-stops the machine after idle and cold-starts it
> on the next request (~1 s). If you want it always-on, edit
> `fly.toml` and set `min_machines_running = 1`.

---

## 3. Frontend → Vercel

1. Go to <https://vercel.com/new> → import the same GitHub repo.
2. **Root Directory**: set to `frontend`.
3. Framework will auto-detect as **Vite**. `vercel.json` handles SPA rewrites.
4. Add environment variable:
   ```
   VITE_API_URL = https://cs2ware-api.fly.dev
   ```
   (no trailing slash, use your real Fly URL)
5. Click **Deploy**. ~30 s later Vercel gives you a URL like `https://cs2ware-xxx.vercel.app`.

**Now circle back to Fly** and whitelist the Vercel origin:
```powershell
cd C:\Users\evanb\Downloads\cs2ware_platform\backend
flyctl secrets set ALLOWED_ORIGINS="https://cs2ware-xxx.vercel.app"
```
Fly rolls out the new machine automatically. The frontend can now call the API.

---

## 4. Loader

The loader is a Windows binary. It has the API host baked in at compile
time, so rebuild it pointing at Fly:

```powershell
cd C:\Users\evanb\Downloads\cs2ware_platform\loader
.\build-prod.bat cs2ware-api.fly.dev
```

This produces `loader\out\cs2ware_loader.exe` that talks to your live API
over HTTPS, and also copies it into `backend\public\download\`. The
backend serves that folder at `/download/cs2ware_loader.exe`, so after
your next `flyctl deploy` the dashboard's **"download loader"** button
works out of the box.

If you want the loader available without a logged-in user, share the
direct URL: `https://cs2ware-api.fly.dev/download/cs2ware_loader.exe`.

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
follow the DNS instructions. Then whitelist the new domain on Fly:
```powershell
flyctl secrets set ALLOWED_ORIGINS="https://cs2ware.com,https://cs2ware-xxx.vercel.app"
```

**Fly (backend)**: add a custom domain + certificate:
```powershell
flyctl certs create api.cs2ware.com
```
Fly prints the DNS records you need at your registrar (one CNAME + one
TXT). Once propagated, rebuild the loader with the new host:
```powershell
.\build-prod.bat api.cs2ware.com
```
and update `VITE_API_URL` on Vercel to `https://api.cs2ware.com`.

---

## 7. First admin login

Once the API is live:

1. Open your Vercel URL
2. Log in with `admin` / the password you set in `ADMIN_BOOTSTRAP_PASSWORD`
3. Go to **/admin** → change the admin password by creating a new admin
   via the db directly (todo: add a change-password UI) **or** rotate
   the bootstrap password:
   ```powershell
   flyctl secrets set ADMIN_BOOTSTRAP_PASSWORD=newpassword
   ```
   Fly redeploys automatically. The bootstrap only applies when a user
   with that username doesn't exist yet, so you may have to delete the
   old admin first via `flyctl ssh console` → `sqlite3 /app/data/data.sqlite`.

---

## 8. Cash App

The `CASHAPP_HANDLE` is already baked into `fly.toml` as `diddyblud212`.
Change it later without a redeploy:
```powershell
flyctl secrets set CASHAPP_HANDLE=yournewtag
```

The buy flow deep-links customers to
`https://cash.app/$<handle>/<amount>`.

---

## Troubleshooting

- **`origin ... not allowed`** in the browser console → add your Vercel
  domain to `ALLOWED_ORIGINS` on Fly (comma-separated, exact match incl.
  `https://`). Supports a wildcard like `*.vercel.app` for previews:
  ```powershell
  flyctl secrets set ALLOWED_ORIGINS="https://your.vercel.app,*.vercel.app"
  ```
- **Machine cold-starts** (first request after idle is slow) → edit
  `fly.toml`, set `min_machines_running = 1`, `flyctl deploy`.
- **DB resets across deploys** → the volume isn't mounted. Check:
  ```powershell
  flyctl volumes list
  flyctl status
  ```
  The volume `cs2ware_data` must exist and be attached to the app.
- **Loader says "offline"** → check:
  - API is reachable: open `/api/health` in the browser
  - Loader was rebuilt with the right host (`build-prod.bat`)
  - Windows firewall isn't blocking the loader
- **See live logs**:
  ```powershell
  flyctl logs
  ```

---

## Alternative: Render.com (paid, $7/mo)

Render's free tier no longer supports disks. If you want to use Render
anyway, edit `render.yaml`:
```yaml
plan: starter          # was: free
```
then push and deploy via <https://dashboard.render.com/blueprints>.
