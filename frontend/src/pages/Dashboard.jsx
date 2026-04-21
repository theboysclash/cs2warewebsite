import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { API_URL } from '../lib/api.js';
import { Copy, Download, KeyRound, RefreshCw, Cpu, Clock, CheckCircle2, XCircle } from 'lucide-react';

const LOADER_URL = `${API_URL || ''}/download/cs2ware_loader.exe`;

function fmt(d) {
    if (!d) return '—';
    const dt = new Date(d);
    return dt.toLocaleString();
}

function statusOf(k) {
    if (k.revoked) return { text: 'revoked',  cls: 'border-danger text-danger' };
    if (k.expired) return { text: 'expired',  cls: 'border-border text-white/50' };
    if (!k.hwid)   return { text: 'unbound',  cls: 'border-accent text-accent' };
    return                { text: 'active',   cls: 'border-good text-good' };
}

export default function Dashboard() {
    const [keys, setKeys]     = useState([]);
    const [orders, setOrders] = useState([]);
    const [err, setErr]       = useState('');
    const [busy, setB]        = useState(true);
    const [redeem, setR]      = useState('');
    const [flash, setF]       = useState('');

    async function load() {
        setB(true); setErr('');
        try {
            const [k, o] = await Promise.all([
                api.get('/keys/mine'),
                api.get('/keys/orders/mine'),
            ]);
            setKeys(k.data.keys);
            setOrders(o.data.orders);
        } catch (ex) {
            setErr(ex?.response?.data?.error || 'failed to load');
        } finally { setB(false); }
    }

    // Auto-refresh every 15s while there's an awaiting_review order so the
    // key shows up as soon as an admin approves it.
    useEffect(() => {
        const pending = orders.some(o => o.status === 'awaiting_review' || o.status === 'pending');
        if (!pending) return;
        const id = setInterval(load, 15000);
        return () => clearInterval(id);
    }, [orders]);

    useEffect(() => { load(); }, []);

    async function copy(t) {
        try { await navigator.clipboard.writeText(t); setF('copied'); setTimeout(() => setF(''), 1200); } catch {}
    }

    async function resetHwid(id) {
        if (!confirm('reset the hwid binding on this key?')) return;
        try { await api.post(`/keys/${id}/reset-hwid`); await load(); }
        catch (ex) { alert(ex?.response?.data?.error || 'failed'); }
    }

    async function doRedeem(e) {
        e.preventDefault();
        if (!redeem.trim()) return;
        try {
            await api.post('/keys/redeem', { code: redeem.trim() });
            setR(''); await load();
        } catch (ex) {
            alert(ex?.response?.data?.error || 'failed to redeem');
        }
    }

    return (
        <div className="max-w-5xl mx-auto px-4 py-10">
            <div className="flex items-center justify-between mb-8">
                <div>
                    <div className="text-xs uppercase tracking-wider text-white/40">your licenses</div>
                    <div className="text-2xl font-medium">dashboard</div>
                </div>
                <div className="flex gap-2">
                    <button className="btn" onClick={load}><RefreshCw size={14} /> refresh</button>
                    <a className="btn" href={LOADER_URL} download>
                        <Download size={14} /> download loader
                    </a>
                    <Link className="btn btn-acc" to="/buy">buy a key</Link>
                </div>
            </div>

            {/* redeem card */}
            <div className="card p-5 mb-6">
                <div className="text-sm font-medium mb-2 flex items-center gap-2">
                    <KeyRound size={16} className="text-accent" /> redeem a code
                </div>
                <form onSubmit={doRedeem} className="flex gap-2">
                    <input className="input font-mono"
                           placeholder="CS2W-XXXX-XXXX-XXXX-XXXX"
                           value={redeem} onChange={e => setR(e.target.value.toUpperCase())} />
                    <button className="btn btn-acc">redeem</button>
                </form>
            </div>

            {/* orders card */}
            {orders.length > 0 && (
                <div className="card overflow-hidden mb-6">
                    <div className="px-5 py-3 border-b border-border text-sm font-medium">
                        recent orders
                    </div>
                    <div className="divide-y divide-border">
                        {orders.slice(0, 5).map(o => <OrderRow key={o.id} o={o} />)}
                    </div>
                </div>
            )}

            {/* keys table */}
            <div className="card overflow-hidden">
                <div className="px-5 py-3 border-b border-border text-sm font-medium flex items-center justify-between">
                    <div>your keys</div>
                    {flash && <div className="text-accent text-xs">{flash}</div>}
                </div>

                {busy ? (
                    <div className="p-6 text-white/50 text-sm">loading…</div>
                ) : err ? (
                    <div className="p-6 text-danger text-sm">{err}</div>
                ) : keys.length === 0 ? (
                    <div className="p-8 text-center text-white/50 text-sm">
                        you don't have any keys yet.{' '}
                        <Link to="/buy" className="text-accent">grab one</Link>.
                    </div>
                ) : (
                    <table className="w-full text-sm">
                        <thead className="text-white/50 text-xs uppercase tracking-wider">
                            <tr>
                                <th className="text-left px-5 py-2">code</th>
                                <th className="text-left px-5 py-2">plan</th>
                                <th className="text-left px-5 py-2">expires</th>
                                <th className="text-left px-5 py-2">hwid</th>
                                <th className="text-left px-5 py-2">status</th>
                                <th className="px-5 py-2"></th>
                            </tr>
                        </thead>
                        <tbody>
                            {keys.map(k => {
                                const st = statusOf(k);
                                return (
                                    <tr key={k.id} className="border-t border-border">
                                        <td className="px-5 py-3 font-mono text-xs">
                                            <div className="flex items-center gap-2">
                                                <span>{k.key_code}</span>
                                                <button onClick={() => copy(k.key_code)}
                                                        className="text-white/40 hover:text-accent">
                                                    <Copy size={12} />
                                                </button>
                                            </div>
                                        </td>
                                        <td className="px-5 py-3">{k.plan}</td>
                                        <td className="px-5 py-3">{k.expires_at ? fmt(k.expires_at) : <span className="text-accent">lifetime</span>}</td>
                                        <td className="px-5 py-3 font-mono text-xs">
                                            {k.hwid
                                                ? <span className="inline-flex items-center gap-1"><Cpu size={10}/>{k.hwid.slice(0, 12)}…</span>
                                                : <span className="text-white/40">—</span>}
                                        </td>
                                        <td className="px-5 py-3">
                                            <span className={`pill ${st.cls}`}>{st.text}</span>
                                        </td>
                                        <td className="px-5 py-3 text-right">
                                            {k.hwid && !k.revoked && !k.expired && (
                                                <button className="btn" onClick={() => resetHwid(k.id)}>
                                                    reset hwid
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                )}
            </div>

            <div className="mt-6 text-xs text-white/40">
                sign in once in the loader and it'll remember you until you sign out — the hwid is bound on first run.
            </div>
        </div>
    );
}

// ── order list row ──────────────────────────────────────────────────
function OrderRow({ o }) {
    const map = {
        pending:         { icon: <Clock size={14} />,        cls: 'text-white/50',  label: 'awaiting payment' },
        awaiting_review: { icon: <Clock size={14} />,        cls: 'text-accent',    label: 'awaiting review' },
        approved:        { icon: <CheckCircle2 size={14} />, cls: 'text-good',      label: 'approved' },
        rejected:        { icon: <XCircle size={14} />,      cls: 'text-danger',    label: 'rejected' },
        expired:         { icon: <XCircle size={14} />,      cls: 'text-white/40',  label: 'expired' },
    };
    const m = map[o.status] || { icon: null, cls: 'text-white/40', label: o.status };
    return (
        <div className="px-5 py-3 flex items-center justify-between text-sm">
            <div className="flex items-center gap-3">
                <span className={`${m.cls}`}>{m.icon}</span>
                <div>
                    <div className="font-mono text-xs text-white/70">{o.reference || '—'}</div>
                    <div className="text-xs text-white/50">
                        {o.plan} · ${Number(o.amount).toFixed(2)} · {fmt(o.created_at)}
                    </div>
                </div>
            </div>
            <div className="text-right">
                <div className={`text-xs ${m.cls}`}>{m.label}</div>
                {o.key_code && (
                    <div className="font-mono text-xs mt-0.5 text-accent">{o.key_code}</div>
                )}
                {o.status === 'rejected' && o.rejected_reason && (
                    <div className="text-[11px] text-white/40 mt-0.5">{o.rejected_reason}</div>
                )}
            </div>
        </div>
    );
}
