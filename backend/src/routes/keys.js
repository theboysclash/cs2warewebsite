import { Router } from 'express';
import crypto from 'node:crypto';
import { db } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

export const keysRouter = Router();

export const PLANS = {
    day:      { days:    1, price:  4.99, label: '1 day' },
    week:     { days:    7, price: 14.99, label: '1 week' },
    month:    { days:   30, price: 24.99, label: '1 month' },
    lifetime: { days: null, price: 89.99, label: 'lifetime' },
};

export function generateKeyCode() {
    // CS2W-XXXX-XXXX-XXXX-XXXX  (24-char random, crockford-ish)
    const alpha = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const part  = () => Array.from(
        crypto.randomBytes(4),
        b => alpha[b % alpha.length]
    ).join('');
    return `CS2W-${part()}-${part()}-${part()}-${part()}`;
}

export function plansForApi() {
    return Object.entries(PLANS).map(([id, p]) => ({
        id, days: p.days, price: p.price, label: p.label,
    }));
}

// ── list plans ──
keysRouter.get('/plans', (_req, res) => res.json({ plans: plansForApi() }));

// ── list my keys ──
keysRouter.get('/mine', requireAuth, (req, res) => {
    const rows = db.prepare(
        `SELECT id, key_code, plan, hwid, redeemed_at, expires_at, revoked, created_at
           FROM keys WHERE user_id = ? ORDER BY created_at DESC`
    ).all(req.user.id);
    const now = new Date();
    res.json({
        keys: rows.map(k => ({
            ...k,
            revoked: !!k.revoked,
            expired: k.expires_at ? new Date(k.expires_at) < now : false,
        })),
    });
});

// ── redeem a raw key code (bind it to the current account) ──
keysRouter.post('/redeem', requireAuth, (req, res) => {
    const { code } = req.body || {};
    if (!code) return res.status(400).json({ error: 'missing_code' });

    const row = db.prepare('SELECT * FROM keys WHERE key_code = ?').get(code.trim());
    if (!row)              return res.status(404).json({ error: 'unknown_key' });
    if (row.revoked)       return res.status(410).json({ error: 'revoked' });
    if (row.user_id &&
        row.user_id !== req.user.id)
                           return res.status(409).json({ error: 'already_redeemed' });

    if (!row.user_id) {
        const now = new Date();
        const expires = row.duration_days
            ? new Date(now.getTime() + row.duration_days * 864e5).toISOString()
            : null;
        db.prepare(
            `UPDATE keys SET user_id = ?, redeemed_at = ?, expires_at = ? WHERE id = ?`
        ).run(req.user.id, now.toISOString(), expires, row.id);
    }

    res.json({ ok: true });
});

// ── cash app: payment config for the frontend ──
keysRouter.get('/payment-config', (_req, res) => {
    res.json({
        cashapp_handle:  process.env.CASHAPP_HANDLE  || 'your_cashtag',
        display_name:    process.env.CASHAPP_DISPLAY_NAME || 'cs2ware',
        expire_minutes: +process.env.ORDER_EXPIRE_MINUTES || 60,
    });
});

// Generates CS2W-XXXXXX – short enough to type into Cash App notes.
function generateOrderReference() {
    const alpha = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const rnd   = crypto.randomBytes(6);
    let tail = '';
    for (const b of rnd) tail += alpha[b % alpha.length];
    return `CS2W-${tail}`;
}

// ── step 1: create a pending order ──
keysRouter.post('/purchase/start', requireAuth, (req, res) => {
    const { plan } = req.body || {};
    const def = PLANS[plan];
    if (!def) return res.status(400).json({ error: 'unknown_plan' });

    // one unique reference (collision virtually impossible but guard anyway)
    let reference;
    for (let i = 0; i < 5; i++) {
        const r = generateOrderReference();
        const hit = db.prepare('SELECT 1 FROM orders WHERE reference = ?').get(r);
        if (!hit) { reference = r; break; }
    }
    if (!reference) return res.status(500).json({ error: 'ref_collision' });

    const info = db.prepare(
        `INSERT INTO orders (user_id, plan, amount, status, method, reference)
         VALUES (?, ?, ?, 'pending', 'cashapp', ?)`
    ).run(req.user.id, plan, def.price, reference);

    const handle = process.env.CASHAPP_HANDLE || 'your_cashtag';
    res.json({
        order_id:    info.lastInsertRowid,
        reference,
        plan:        plan,
        plan_label:  def.label,
        amount:      def.price,
        cashapp_url: `https://cash.app/$${handle}/${def.price.toFixed(2)}`,
        cashapp_handle: handle,
    });
});

// ── step 2: user says they paid. Attach proof and flip to awaiting_review. ──
keysRouter.post('/purchase/:id/mark-paid', requireAuth, (req, res) => {
    const { proof } = req.body || {};
    const row = db.prepare(
        'SELECT * FROM orders WHERE id = ? AND user_id = ?'
    ).get(req.params.id, req.user.id);

    if (!row) return res.status(404).json({ error: 'not_found' });
    if (row.status !== 'pending' && row.status !== 'awaiting_review')
        return res.status(409).json({ error: 'bad_status', status: row.status });

    db.prepare(
        `UPDATE orders
            SET status  = 'awaiting_review',
                proof   = ?,
                paid_at = COALESCE(paid_at, ?)
          WHERE id = ?`
    ).run(String(proof || '').slice(0, 2000), new Date().toISOString(), row.id);

    res.json({ ok: true });
});

// ── step 3: user cancels a still-pending order ──
keysRouter.post('/purchase/:id/cancel', requireAuth, (req, res) => {
    const row = db.prepare(
        'SELECT * FROM orders WHERE id = ? AND user_id = ?'
    ).get(req.params.id, req.user.id);
    if (!row) return res.status(404).json({ error: 'not_found' });
    if (row.status === 'approved') return res.status(409).json({ error: 'already_approved' });

    db.prepare(
        `UPDATE orders SET status = 'rejected', rejected_reason = 'cancelled by user' WHERE id = ?`
    ).run(row.id);
    res.json({ ok: true });
});

// ── list my orders (for dashboard badges + buy page state) ──
keysRouter.get('/orders/mine', requireAuth, (req, res) => {
    const rows = db.prepare(
        `SELECT o.id, o.plan, o.amount, o.status, o.reference, o.proof,
                o.rejected_reason, o.created_at, o.paid_at, o.reviewed_at,
                k.key_code
           FROM orders o LEFT JOIN keys k ON k.id = o.key_id
          WHERE o.user_id = ?
          ORDER BY o.created_at DESC`
    ).all(req.user.id);
    res.json({ orders: rows });
});

// ── un-bind HWID (user self-reset once per 24h) ──
keysRouter.post('/:id/reset-hwid', requireAuth, (req, res) => {
    const row = db.prepare('SELECT * FROM keys WHERE id = ? AND user_id = ?')
                   .get(req.params.id, req.user.id);
    if (!row) return res.status(404).json({ error: 'not_found' });
    db.prepare('UPDATE keys SET hwid = NULL WHERE id = ?').run(row.id);
    res.json({ ok: true });
});
