import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { generateKeyCode, PLANS } from './keys.js';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);

// ── overview ──
adminRouter.get('/stats', (_req, res) => {
    const users   = db.prepare('SELECT COUNT(*) c FROM users').get().c;
    const keys    = db.prepare('SELECT COUNT(*) c FROM keys').get().c;
    const orders  = db.prepare('SELECT COUNT(*) c FROM orders').get().c;
    const pending = db.prepare(
        `SELECT COUNT(*) c FROM orders WHERE status IN ('pending','awaiting_review')`
    ).get().c;
    const sold    = db.prepare(
        `SELECT COALESCE(SUM(amount),0) total
           FROM orders WHERE status IN ('approved','completed')`
    ).get().total;
    res.json({ users, keys, orders, pending, revenue: sold });
});

// ── list users ──
adminRouter.get('/users', (_req, res) => {
    const rows = db.prepare(
        `SELECT u.id, u.username, u.email, u.is_admin, u.created_at,
                (SELECT COUNT(*) FROM keys k WHERE k.user_id = u.id) AS keys_count
           FROM users u ORDER BY u.created_at DESC`
    ).all();
    res.json({ users: rows.map(u => ({ ...u, is_admin: !!u.is_admin })) });
});

// ── list keys ──
adminRouter.get('/keys', (_req, res) => {
    const rows = db.prepare(
        `SELECT k.*, u.username AS owner
           FROM keys k LEFT JOIN users u ON u.id = k.user_id
           ORDER BY k.created_at DESC`
    ).all();
    const now = new Date();
    res.json({
        keys: rows.map(k => ({
            ...k,
            revoked: !!k.revoked,
            expired: k.expires_at ? new Date(k.expires_at) < now : false,
        })),
    });
});

// ── generate N unredeemed keys ──
adminRouter.post('/keys/generate', (req, res) => {
    const { plan = 'month', count = 1, notes = null } = req.body || {};
    const def = PLANS[plan];
    if (!def) return res.status(400).json({ error: 'unknown_plan' });
    const n = Math.max(1, Math.min(100, parseInt(count, 10) || 1));

    const ins = db.prepare(
        `INSERT INTO keys (key_code, plan, duration_days, notes) VALUES (?, ?, ?, ?)`
    );
    const created = [];
    const tx = db.transaction(() => {
        for (let i = 0; i < n; i++) {
            const code = generateKeyCode();
            ins.run(code, plan, def.days, notes);
            created.push(code);
        }
    });
    tx();
    res.json({ codes: created });
});

// ── revoke / unrevoke ──
adminRouter.post('/keys/:id/revoke', (req, res) => {
    db.prepare('UPDATE keys SET revoked = 1 WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
});
adminRouter.post('/keys/:id/unrevoke', (req, res) => {
    db.prepare('UPDATE keys SET revoked = 0 WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
});

// ── reset HWID on any key ──
adminRouter.post('/keys/:id/reset-hwid', (req, res) => {
    db.prepare('UPDATE keys SET hwid = NULL WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
});

// ── delete ──
adminRouter.delete('/keys/:id', (req, res) => {
    db.prepare('DELETE FROM keys WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
});

// ──────────────────────────────────────────────────────────────
//  Orders / payments
// ──────────────────────────────────────────────────────────────

// Optional ?status=awaiting_review  (comma-sep list supported)
adminRouter.get('/orders', (req, res) => {
    const filter = (req.query.status || '').toString().trim();
    let rows;
    if (filter) {
        const parts = filter.split(',').map(s => s.trim()).filter(Boolean);
        const q = `SELECT o.*, u.username, k.key_code
                     FROM orders o
                     JOIN users u ON u.id = o.user_id
                     LEFT JOIN keys k ON k.id = o.key_id
                    WHERE o.status IN (${parts.map(() => '?').join(',')})
                    ORDER BY o.created_at DESC`;
        rows = db.prepare(q).all(...parts);
    } else {
        rows = db.prepare(
            `SELECT o.*, u.username, k.key_code
               FROM orders o
               JOIN users u ON u.id = o.user_id
               LEFT JOIN keys k ON k.id = o.key_id
               ORDER BY o.created_at DESC
               LIMIT 200`
        ).all();
    }
    res.json({ orders: rows });
});

// Approve  → generates a key bound to the order's user, marks order approved.
adminRouter.post('/orders/:id/approve', (req, res) => {
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
    if (!order)                        return res.status(404).json({ error: 'not_found' });
    if (order.status === 'approved')   return res.status(409).json({ error: 'already_approved' });
    if (order.status === 'rejected')   return res.status(409).json({ error: 'already_rejected' });

    const def = PLANS[order.plan];
    if (!def) return res.status(400).json({ error: 'unknown_plan' });

    const now     = new Date();
    const expires = def.days ? new Date(now.getTime() + def.days * 864e5).toISOString() : null;
    const code    = generateKeyCode();

    let keyRow;
    const tx = db.transaction(() => {
        const k = db.prepare(
            `INSERT INTO keys (key_code, plan, duration_days, user_id,
                               redeemed_at, expires_at, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(code, order.plan, def.days, order.user_id,
              now.toISOString(), expires, `order#${order.id} ${order.reference || ''}`.trim());
        db.prepare(
            `UPDATE orders
                SET status      = 'approved',
                    key_id      = ?,
                    reviewed_at = ?,
                    reviewed_by = ?
              WHERE id = ?`
        ).run(k.lastInsertRowid, now.toISOString(), req.user.id, order.id);
        keyRow = db.prepare('SELECT * FROM keys WHERE id = ?').get(k.lastInsertRowid);
    });
    tx();

    res.json({ ok: true, key: { ...keyRow, revoked: !!keyRow.revoked } });
});

adminRouter.post('/orders/:id/reject', (req, res) => {
    const { reason } = req.body || {};
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
    if (!order) return res.status(404).json({ error: 'not_found' });
    if (order.status === 'approved') return res.status(409).json({ error: 'already_approved' });

    db.prepare(
        `UPDATE orders
            SET status = 'rejected',
                rejected_reason = ?,
                reviewed_at = ?,
                reviewed_by = ?
          WHERE id = ?`
    ).run(String(reason || 'rejected').slice(0, 500),
          new Date().toISOString(), req.user.id, order.id);
    res.json({ ok: true });
});
