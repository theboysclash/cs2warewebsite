# cs2ware

Full-stack licensing platform:

- **website** — React + Vite + Tailwind. Users register, buy keys via Cash App, manage their licence.
- **api** — Node + Express + SQLite. HWID-bound keys, admin approval for Cash App orders, DPAPI-aware session tokens.
- **loader** — C++ Win32 GUI that authenticates, stays signed in across runs, and launches the cheat.

```
├── frontend/           # deploys to Vercel (vercel.json)
├── backend/            # deploys to Fly.io (fly.toml + Dockerfile)
├── loader/             # compiles locally with MSVC
├── render.yaml         # optional Render blueprint (paid tier)
└── DEPLOYMENT.md       # full step-by-step guide
```

---

## Ship it (GitHub → Fly.io → Vercel)

### 1. Push this folder to GitHub

Using GitHub Desktop: **File → Add Local Repository → point at this folder → Publish repository**.

Using the CLI:

```powershell
cd C:\Users\evanb\Downloads\cs2ware_platform
git add .
git commit -m "cs2ware platform"
git branch -M main
git remote add origin https://github.com/<your-username>/cs2ware.git
git push -u origin main
```

### 2. Deploy the API on Fly.io

One-time setup — install the CLI, sign up (credit card required for
anti-abuse, free tier is not charged):
```powershell
iwr https://fly.io/install.ps1 -useb | iex
# close & reopen PowerShell so flyctl is on PATH
flyctl auth signup   # or: flyctl auth login
```

Deploy:
```powershell
cd C:\Users\evanb\Downloads\cs2ware_platform\backend
.\deploy-to-fly.bat your-admin-password-here
```

The script creates the app, a 1 GB persistent volume, generates a random
`JWT_SECRET`, and deploys. When it finishes you get a URL like
`https://cs2ware-api.fly.dev` — verify with `/api/health`.

> If the app name is taken, edit `backend/fly.toml` and change
> `app = 'cs2ware-api'` to something unique, then rerun the script.

### 3. Deploy the website on Vercel

1. Go to <https://vercel.com/new>, import the same repo.
2. **Root Directory**: `frontend`. Vercel auto-detects Vite.
3. Add one env var: `VITE_API_URL = https://cs2ware-api.fly.dev` (no trailing slash, use your real Fly URL).
4. **Deploy**. You get a URL like `https://cs2ware-xxx.vercel.app`.
5. **Whitelist that URL on Fly** so the browser can call the API:
   ```powershell
   flyctl secrets set ALLOWED_ORIGINS="https://cs2ware-xxx.vercel.app"
   ```

### 4. Rebuild the loader with the production URL

```powershell
cd loader
.\build-prod.bat cs2ware-api.fly.dev
```

Ships `loader\out\cs2ware_loader.exe` that talks to your live API over HTTPS,
and copies it to `backend/public/download/` so the dashboard's "download loader"
button works once the backend picks it up.

Full deep-dive, custom domains, troubleshooting → see [`DEPLOYMENT.md`](./DEPLOYMENT.md).

---

## Local dev

Three terminals:

```powershell
# 1. backend (http://localhost:4000)
cd backend
copy .env.example .env
npm install
npm run start

# 2. frontend (http://localhost:5173, proxies /api → 4000)
cd frontend
npm install
npm run dev

# 3. loader (native MSVC)
cd loader
.\build-msvc.bat
.\out\cs2ware_loader.exe
```

Default admin: `admin` / `changeme` (override in `backend/.env`).

---

## How the HWID + session flow works

1. User registers on the site — token stored in `localStorage`.
2. User clicks a plan on `/buy` → backend creates a `pending` order with a reference
   like `CS2W-YJUF2R` and deep-links them to `cash.app/$diddyblud212/<amount>`.
3. User pays in Cash App, pastes proof on the site → order flips to `awaiting_review`.
4. Admin sees it in `/admin` → clicks **approve** → backend issues a key bound
   to the user.
5. User downloads the loader. First run prompts username/password; the loader
   computes an HWID (volume serial + MAC + CPU id + PC name → SHA-256) and
   posts it to `/api/loader/login`. Backend binds the key to that HWID on
   first successful login.
6. Loader stores the JWT encrypted with **DPAPI** in `%APPDATA%\cs2ware\session.bin`.
   Next launch it silently validates via `/api/loader/validate` — no prompt.
7. `cs2ware_external.exe` next to the loader gets launched. If it's missing,
   the loader shows a clear error (it does **not** download the cheat).

---

## API surface

<details>
<summary>auth / web (click to expand)</summary>

- `POST /api/auth/register` `{ username, email, password }`
- `POST /api/auth/login`    `{ username, password }`
- `GET  /api/auth/me`
- `POST /api/auth/logout`
</details>

<details>
<summary>keys / orders (web, authed)</summary>

- `GET  /api/keys/plans`
- `GET  /api/keys/mine`
- `POST /api/keys/redeem` `{ code }`
- `GET  /api/keys/payment-config`
- `POST /api/keys/purchase/start` `{ plan }`
- `POST /api/keys/purchase/:id/mark-paid` `{ proof }`
- `POST /api/keys/purchase/:id/cancel`
- `GET  /api/keys/orders/mine`
- `POST /api/keys/:id/reset-hwid`
</details>

<details>
<summary>admin</summary>

- `GET    /api/admin/stats`
- `GET    /api/admin/users`
- `GET    /api/admin/keys`
- `POST   /api/admin/keys/generate` `{ plan, count }`
- `POST   /api/admin/keys/:id/revoke|unrevoke|reset-hwid`
- `DELETE /api/admin/keys/:id`
- `GET    /api/admin/orders?status=awaiting_review`
- `POST   /api/admin/orders/:id/approve`
- `POST   /api/admin/orders/:id/reject` `{ reason }`
</details>

<details>
<summary>loader</summary>

- `POST /api/loader/login`    `{ username, password, hwid }`
- `POST /api/loader/validate` `{ hwid }` with `Bearer <jwt>`
- `POST /api/loader/logout`
</details>

---

## Files you should never commit

`.gitignore` already excludes them, but be aware:

- `backend/.env` — secrets
- `backend/data.sqlite*` — user database
- `backend/public/download/*.exe` — your binaries
- `loader/out/` — build artefacts

Set the same values as **env vars on Render** instead.
