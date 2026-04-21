# cs2ware loader

A small console app that authenticates the user against the licensing API,
binds the machine's HWID, and then launches `cs2ware_external.exe`.

## What it does on each run

1. Computes a stable HWID (SHA-256 of volume serial + first MAC + CPU id + PC name).
2. Tries to reuse a saved session (DPAPI-encrypted, in `%APPDATA%\cs2ware\session.bin`) via `POST /api/loader/validate`.
3. If that fails, prompts for username + password and calls `POST /api/loader/login` with the HWID. On success the JWT is saved so you stay signed in.
4. Downloads `cs2ware_external.exe` from `/download/cs2ware_external.exe` if missing, then launches it.

## Build

From this folder, run `build.bat`. Either:

- open any **Developer Command Prompt for VS**, or
- just run the script and it will locate MSVC via `vswhere` automatically.

Output: `out\cs2ware_loader.exe`. The script also copies it to
`..\backend\public\download\cs2ware_loader.exe` so the website's
"download loader" button works out of the box.

### Pointing at a different backend

Override the defaults at compile time:

```
cl /nologo /std:c++17 /EHsc /O2 /W3 ^
   /DUNICODE /D_UNICODE ^
   /DCS2W_API_HOST=L"\"api.yourdomain.com\"" ^
   /DCS2W_API_PORT=443 /DCS2W_USE_HTTPS=1 ^
   /Fe:out\cs2ware_loader.exe loader.cpp
```

## Flags

- `cs2ware_loader.exe --logout` — wipes the saved session on this machine.
