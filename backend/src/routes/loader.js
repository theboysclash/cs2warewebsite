import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { db } from '../db.js';
import { signToken, requireAuth } from '../middleware/auth.js';

export const loaderRouter = Router();

const LOADER_SESSION_DAYS = 30;

function issueLoaderSession(userId, hwid) {
    const tokenId = crypto.randomBytes(32).toString('hex');
    const jwt = signToken({ sub: userId, source: 'loader', hwid, tokenId });
    const exp = new Date(Date.now() + LOADER_SESSION_DAYS * 864e5).toISOString();
    db.prepare(
        `INSERT INTO sessions (token, user_id, hwid, source, expires_at)
         VALUES (?, ?, ?, 'loader', ?)`
    ).run(jwt, userId, hwid, exp);
    return { token: jwt, expires_at: exp };
}

function activeKeyForUser(userId, hwid) {
    const now = new Date().toISOString();
    // Best key: not revoked, not expired, either unbound or matches HWID.
    return db.prepare(
        `SELECT * FROM keys
           WHERE user_id = ?
             AND revoked = 0
             AND (expires_at IS NULL OR expires_at > ?)
             AND (hwid IS NULL OR hwid = ?)
         ORDER BY (hwid = ?) DESC, created_at DESC
         LIMIT 1`
    ).get(userId, now, hwid, hwid);
}

function buildLicenseEnvelope(key) {
    if (!key) return null;
    return {
        id:          key.id,
        key_code:    key.key_code,
        plan:        key.plan,
        hwid:        key.hwid,
        expires_at:  key.expires_at,
        lifetime:    !key.expires_at,
    };
}

// ── login from the loader (username/password + hwid) ──
loaderRouter.post('/login', (req, res) => {
    const { username, password, hwid } = req.body || {};
    if (!username || !password || !hwid)
        return res.status(400).json({ error: 'missing_fields' });

    const row = db.prepare(
        `SELECT id, password_hash FROM users WHERE username = ? OR email = ?`
    ).get(username, username);
    if (!row || !bcrypt.compareSync(password, row.password_hash))
        return res.status(401).json({ error: 'bad_credentials' });

    const key = activeKeyForUser(row.id, hwid);
    if (!key) return res.status(403).json({ error: 'no_active_key' });

    // Bind HWID on first successful loader login with this key.
    if (!key.hwid) {
        db.prepare('UPDATE keys SET hwid = ? WHERE id = ?').run(hwid, key.id);
        key.hwid = hwid;
    } else if (key.hwid !== hwid) {
        return res.status(403).json({ error: 'hwid_mismatch' });
    }

    const { token, expires_at } = issueLoaderSession(row.id, hwid);
    res.json({
        token,
        expires_at,
        license: buildLicenseEnvelope(key),
    });
});

// ── validate a stored token (stay-signed-in) ──
loaderRouter.post('/validate', requireAuth, (req, res) => {
    if (req.session.source !== 'loader')
        return res.status(401).json({ error: 'wrong_source' });

    const { hwid } = req.body || {};
    if (!hwid)                   return res.status(400).json({ error: 'missing_hwid' });
    if (req.session.hwid !== hwid)
                                 return res.status(403).json({ error: 'hwid_mismatch' });

    const key = activeKeyForUser(req.user.id, hwid);
    if (!key) return res.status(403).json({ error: 'no_active_key' });
    if (key.hwid && key.hwid !== hwid)
              return res.status(403).json({ error: 'hwid_mismatch' });

    res.json({
        user:    { id: req.user.id, username: req.user.username },
        license: buildLicenseEnvelope(key),
    });
});

// ── sign out from the loader ──
loaderRouter.post('/logout', requireAuth, (req, res) => {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(req.session.token);
    res.json({ ok: true });
});
