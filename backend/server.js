import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { bootstrapAdmin } from './src/db.js';
import { authRouter   } from './src/routes/auth.js';
import { keysRouter   } from './src/routes/keys.js';
import { adminRouter  } from './src/routes/admin.js';
import { loaderRouter } from './src/routes/loader.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app       = express();
const PORT      = parseInt(process.env.PORT || '4000', 10);
const HOST      = process.env.HOST || '0.0.0.0';

// ── CORS ─────────────────────────────────────────────────────────────
// In dev / when ALLOWED_ORIGINS is empty, reflect the caller's origin.
// In prod, set ALLOWED_ORIGINS to a comma-separated list of your Vercel
// domains, e.g.  https://cs2ware.vercel.app,https://cs2ware.com
const allowList = (process.env.ALLOWED_ORIGINS || '')
    .split(',').map(s => s.trim()).filter(Boolean);

app.use(cors({
    origin(origin, cb) {
        // allow curl / native loaders / same-origin (no Origin header)
        if (!origin)                         return cb(null, true);
        if (allowList.length === 0)          return cb(null, true);
        if (allowList.includes(origin))      return cb(null, true);
        // common wildcards for Vercel preview deploys
        if (allowList.some(p => p.startsWith('*.') &&
            origin.endsWith(p.slice(1))))    return cb(null, true);
        return cb(new Error(`origin ${origin} not allowed`));
    },
    credentials: false,
}));
app.use(express.json({ limit: '256kb' }));

app.get('/api/health', (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));

app.use('/api/auth',   authRouter);
app.use('/api/keys',   keysRouter);
app.use('/api/admin',  adminRouter);
app.use('/api/loader', loaderRouter);

// ── static: loader download + raw EXE ──
app.use('/download', express.static(path.join(__dirname, 'public', 'download')));

// ── SPA fallback for the built frontend (optional) ──
const frontendDist = path.join(__dirname, '..', 'frontend', 'dist');
app.use(express.static(frontendDist));
app.get(/^(?!\/api|\/download).*/, (_req, res) => {
    res.sendFile(path.join(frontendDist, 'index.html'), err => {
        if (err) res.status(404).send('frontend not built yet — run `npm run build` in frontend/');
    });
});

bootstrapAdmin();

app.listen(PORT, HOST, () => {
    console.log(`[cs2ware] API listening on http://${HOST}:${PORT}`);
});
