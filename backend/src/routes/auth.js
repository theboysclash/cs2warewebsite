import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { db } from '../db.js';
import { signToken, requireAuth } from '../middleware/auth.js';

export const authRouter = Router();

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function issueSession(userId, source, hwid = null) {
    const token = crypto.randomBytes(32).toString('hex');
    const jwt   = signToken({ sub: userId, source, hwid, tokenId: token });
    const exp   = new Date(Date.now() + THIRTY_DAYS_MS).toISOString();
    db.prepare(
        `INSERT INTO sessions (token, user_id, hwid, source, expires_at)
         VALUES (?, ?, ?, ?, ?)`
    ).run(jwt, userId, hwid, source, exp);
    return { jwt, exp };
}

// ── register ──
authRouter.post('/register', (req, res) => {
    const { username, email, password } = req.body || {};
    if (!username || !email || !password)
        return res.status(400).json({ error: 'missing_fields' });
    if (password.length < 6)
        return res.status(400).json({ error: 'password_too_short' });

    const exists = db.prepare('SELECT 1 FROM users WHERE username = ? OR email = ?').get(username, email);
    if (exists) return res.status(409).json({ error: 'user_exists' });

    const hash = bcrypt.hashSync(password, 10);
    const info = db.prepare(
        `INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)`
    ).run(username, email, hash);

    const { jwt, exp } = issueSession(info.lastInsertRowid, 'web');
    res.json({
        token: jwt,
        expires_at: exp,
        user: { id: info.lastInsertRowid, username, email, is_admin: 0 },
    });
});

// ── login (web) ──
authRouter.post('/login', (req, res) => {
    const { username, password } = req.body || {};
    if (!username || !password)
        return res.status(400).json({ error: 'missing_fields' });

    const row = db.prepare(
        `SELECT id, username, email, password_hash, is_admin
           FROM users WHERE username = ? OR email = ?`
    ).get(username, username);
    if (!row)                                       return res.status(401).json({ error: 'bad_credentials' });
    if (!bcrypt.compareSync(password, row.password_hash))
                                                    return res.status(401).json({ error: 'bad_credentials' });

    const { jwt, exp } = issueSession(row.id, 'web');
    res.json({
        token: jwt,
        expires_at: exp,
        user: { id: row.id, username: row.username, email: row.email, is_admin: !!row.is_admin },
    });
});

// ── whoami (web) ──
authRouter.get('/me', requireAuth, (req, res) => {
    res.json({ user: { ...req.user, is_admin: !!req.user.is_admin } });
});

// ── logout ──
authRouter.post('/logout', requireAuth, (req, res) => {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(req.session.token);
    res.json({ ok: true });
});
