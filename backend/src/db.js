import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Persistent storage path: honour DATA_DIR in containers (Render disk,
// Fly volume, Docker volume), fall back to ./data.sqlite in dev.
const DATA_DIR = process.env.DATA_DIR
    ? path.resolve(process.env.DATA_DIR)
    : path.join(__dirname, '..');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = path.join(DATA_DIR, 'data.sqlite');

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ──────────────────────────────────────────────────────────────
//  Schema
// ──────────────────────────────────────────────────────────────
db.exec(`
CREATE TABLE IF NOT EXISTS users (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    username       TEXT    UNIQUE NOT NULL,
    email          TEXT    UNIQUE NOT NULL,
    password_hash  TEXT    NOT NULL,
    is_admin       INTEGER NOT NULL DEFAULT 0,
    created_at     TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS keys (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    key_code      TEXT    UNIQUE NOT NULL,
    plan          TEXT    NOT NULL,
    duration_days INTEGER,                       -- NULL = lifetime
    user_id       INTEGER REFERENCES users(id),  -- redeemer
    hwid          TEXT,                           -- bound on first loader login
    redeemed_at   TEXT,
    expires_at    TEXT,                           -- NULL = never
    revoked       INTEGER NOT NULL DEFAULT 0,
    notes         TEXT,
    created_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS orders (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id         INTEGER NOT NULL REFERENCES users(id),
    plan            TEXT NOT NULL,
    amount          REAL NOT NULL,
    -- pending | awaiting_review | approved | rejected | expired
    status          TEXT NOT NULL DEFAULT 'pending',
    method          TEXT NOT NULL DEFAULT 'cashapp',
    reference       TEXT UNIQUE,                  -- CS2W-XXXXXX
    proof           TEXT,                         -- user-submitted tx note/screenshot
    rejected_reason TEXT,
    key_id          INTEGER REFERENCES keys(id),
    created_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    paid_at         TEXT,
    reviewed_at     TEXT,
    reviewed_by     INTEGER REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_orders_status  ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_user    ON orders(user_id);

CREATE TABLE IF NOT EXISTS sessions (
    token       TEXT PRIMARY KEY,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    hwid        TEXT,
    source      TEXT NOT NULL,                   -- 'web' | 'loader'
    expires_at  TEXT NOT NULL,
    created_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);

// ── migration: add new columns to orders if they are missing ─────────
(function migrateOrders() {
    const cols = db.prepare(`PRAGMA table_info(orders)`).all().map(c => c.name);
    const add = (name, type) => {
        if (!cols.includes(name))
            db.exec(`ALTER TABLE orders ADD COLUMN ${name} ${type}`);
    };
    add('method',          `TEXT NOT NULL DEFAULT 'cashapp'`);
    add('reference',       `TEXT`);
    add('proof',           `TEXT`);
    add('rejected_reason', `TEXT`);
    add('paid_at',         `TEXT`);
    add('reviewed_at',     `TEXT`);
    add('reviewed_by',     `INTEGER`);
    try { db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_ref ON orders(reference)`); } catch {}
})();

// ──────────────────────────────────────────────────────────────
//  Bootstrap admin
// ──────────────────────────────────────────────────────────────
export function bootstrapAdmin() {
    const name   = process.env.ADMIN_BOOTSTRAP_USERNAME || 'admin';
    const passwd = process.env.ADMIN_BOOTSTRAP_PASSWORD || 'changeme';
    const row    = db.prepare('SELECT id, is_admin FROM users WHERE username = ?').get(name);
    if (!row) {
        const hash = bcrypt.hashSync(passwd, 10);
        db.prepare(`INSERT INTO users (username, email, password_hash, is_admin)
                    VALUES (?, ?, ?, 1)`).run(name, `${name}@local`, hash);
        console.log(`[db] bootstrapped admin '${name}' with password '${passwd}'`);
    } else if (!row.is_admin) {
        db.prepare('UPDATE users SET is_admin = 1 WHERE id = ?').run(row.id);
        console.log(`[db] elevated existing '${name}' to admin`);
    }
}
