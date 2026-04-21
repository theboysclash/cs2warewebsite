import jwt from 'jsonwebtoken';
import { db } from '../db.js';

const SECRET = () => process.env.JWT_SECRET || 'dev-secret-change-me';

export function signToken(payload, options = {}) {
    return jwt.sign(payload, SECRET(), { expiresIn: '30d', ...options });
}

export function verifyToken(token) {
    try { return jwt.verify(token, SECRET()); }
    catch { return null; }
}

export function requireAuth(req, res, next) {
    const hdr = req.headers.authorization || '';
    const tok = hdr.startsWith('Bearer ') ? hdr.slice(7) : null;
    if (!tok) return res.status(401).json({ error: 'no_token' });

    const payload = verifyToken(tok);
    if (!payload) return res.status(401).json({ error: 'bad_token' });

    const row = db.prepare(
        `SELECT token, user_id, hwid, source, expires_at
           FROM sessions WHERE token = ?`
    ).get(tok);
    if (!row)                                  return res.status(401).json({ error: 'session_revoked' });
    if (new Date(row.expires_at) < new Date()) return res.status(401).json({ error: 'session_expired' });

    req.user    = db.prepare('SELECT id, username, email, is_admin FROM users WHERE id = ?').get(row.user_id);
    req.session = row;
    next();
}

export function requireAdmin(req, res, next) {
    if (!req.user || !req.user.is_admin) return res.status(403).json({ error: 'admin_only' });
    next();
}
