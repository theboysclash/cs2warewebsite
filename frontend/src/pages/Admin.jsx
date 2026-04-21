import { useEffect, useState } from 'react';
import api from '../lib/api.js';
import { Copy, RefreshCw, Trash2, RotateCcw, Ban, Check, X, DollarSign } from 'lucide-react';

function Stat({ label, value, accent }) {
    return (
        <div className={`card p-4 ${accent ? 'border-accent' : ''}`}>
            <div className="text-xs uppercase tracking-wider text-white/40">{label}</div>
            <div className={`text-xl mt-1 ${accent ? 'text-accent' : ''}`}>{value}</div>
        </div>
    );
}

function statusOf(k) {
    if (k.revoked) return { t: 'revoked', c: 'border-danger text-danger' };
    if (k.expired) return { t: 'expired', c: 'border-border text-white/50' };
    if (!k.hwid)   return { t: 'unbound', c: 'border-accent text-accent' };
    return                { t: 'active',  c: 'border-good text-good' };
}

export default function Admin() {
    const [stats, setStats]   = useState(null);
    const [users, setUsers]   = useState([]);
    const [keys, setKeys]     = useState([]);
    const [orders, setOrders] = useState([]);
    const [busy, setB]        = useState(true);
    const [plan, setPlan]     = useState('month');
    const [count, setCnt]     = useState(1);
    const [generated, setG]   = useState([]);
    const [actBusy, setAct]   = useState(''); // order id currently being acted on

    async function load() {
        setB(true);
        try {
            const [s, u, k, o] = await Promise.all([
                api.get('/admin/stats'),
                api.get('/admin/users'),
                api.get('/admin/keys'),
                api.get('/admin/orders'),
            ]);
            setStats(s.data);
            setUsers(u.data.users);
            setKeys(k.data.keys);
            setOrders(o.data.orders);
        } finally { setB(false); }
    }

    useEffect(() => { load(); }, []);

    // Keep the admin panel live while there is pending work.
    useEffect(() => {
        const pending = orders.some(o =>
            o.status === 'awaiting_review' || o.status === 'pending');
        if (!pending) return;
        const id = setInterval(load, 20000);
        return () => clearInterval(id);
    }, [orders]);

    async function approve(id) {
        setAct(id + ':a');
        try { await api.post(`/admin/orders/${id}/approve`); await load(); }
        catch (ex) { alert(ex?.response?.data?.error || 'failed'); }
        finally { setAct(''); }
    }
    async function reject(id) {
        const reason = prompt('reason (optional):', 'payment not received');
        if (reason === null) return;
        setAct(id + ':r');
        try { await api.post(`/admin/orders/${id}/reject`, { reason }); await load(); }
        catch (ex) { alert(ex?.response?.data?.error || 'failed'); }
        finally { setAct(''); }
    }

    async function gen() {
        try {
            const { data } = await api.post('/admin/keys/generate',
                { plan, count: Number(count) || 1 });
            setG(data.codes);
            await load();
        } catch (ex) { alert(ex?.response?.data?.error || 'failed'); }
    }

    async function revoke(id, un = false) {
        await api.post(`/admin/keys/${id}/${un ? 'unrevoke' : 'revoke'}`);
        await load();
    }
    async function resetHwid(id) {
        await api.post(`/admin/keys/${id}/reset-hwid`); await load();
    }
    async function del(id) {
        if (!confirm('delete this key permanently?')) return;
        await api.delete(`/admin/keys/${id}`); await load();
    }

    return (
        <div className="max-w-6xl mx-auto px-4 py-10">
            <div className="flex items-center justify-between mb-6">
                <div>
                    <div className="text-xs uppercase tracking-wider text-accent">admin</div>
                    <div className="text-2xl font-medium">control panel</div>
                </div>
                <button className="btn" onClick={load}><RefreshCw size={14}/> refresh</button>
            </div>

            {/* stats */}
            {stats && (
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-8">
                    <Stat label="users"   value={stats.users} />
                    <Stat label="keys"    value={stats.keys} />
                    <Stat label="orders"  value={stats.orders} />
                    <Stat label="pending" value={stats.pending ?? 0}
                          accent={(stats.pending || 0) > 0} />
                    <Stat label="revenue" value={'$' + stats.revenue.toFixed(2)} />
                </div>
            )}

            {/* payments */}
            <div className="card overflow-hidden mb-8">
                <div className="px-5 py-3 border-b border-border text-sm font-medium flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <DollarSign size={14} className="text-accent" />
                        payments
                        {stats?.pending > 0 && (
                            <span className="pill border-accent text-accent ml-2">
                                {stats.pending} to review
                            </span>
                        )}
                    </div>
                </div>
                {busy ? (
                    <div className="p-6 text-white/50 text-sm">loading…</div>
                ) : orders.length === 0 ? (
                    <div className="p-6 text-white/50 text-sm">no orders yet.</div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead className="text-white/50 text-xs uppercase tracking-wider">
                                <tr>
                                    <th className="text-left px-5 py-2">ref</th>
                                    <th className="text-left px-5 py-2">user</th>
                                    <th className="text-left px-5 py-2">plan</th>
                                    <th className="text-left px-5 py-2">amount</th>
                                    <th className="text-left px-5 py-2">proof</th>
                                    <th className="text-left px-5 py-2">status</th>
                                    <th className="text-left px-5 py-2">placed</th>
                                    <th className="px-5 py-2"></th>
                                </tr>
                            </thead>
                            <tbody>
                                {orders.map(o => (
                                    <OrderAdminRow key={o.id} o={o}
                                        onApprove={() => approve(o.id)}
                                        onReject={() => reject(o.id)}
                                        busy={actBusy.startsWith(String(o.id))} />
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* key gen */}
            <div className="card p-5 mb-8">
                <div className="text-sm font-medium mb-3">generate keys</div>
                <div className="flex gap-2 flex-wrap items-end">
                    <div>
                        <label className="label">plan</label>
                        <select className="input" value={plan} onChange={e => setPlan(e.target.value)}>
                            <option value="day">day</option>
                            <option value="week">week</option>
                            <option value="month">month</option>
                            <option value="lifetime">lifetime</option>
                        </select>
                    </div>
                    <div>
                        <label className="label">count</label>
                        <input type="number" min="1" max="100" className="input w-24"
                               value={count} onChange={e => setCnt(e.target.value)} />
                    </div>
                    <button className="btn btn-acc" onClick={gen}>generate</button>
                </div>

                {generated.length > 0 && (
                    <div className="mt-4 text-xs font-mono space-y-1">
                        <div className="text-accent">new codes:</div>
                        {generated.map(c => (
                            <div key={c} className="flex items-center gap-2">
                                <span>{c}</span>
                                <button className="text-white/40 hover:text-accent"
                                        onClick={() => navigator.clipboard.writeText(c)}>
                                    <Copy size={12} />
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* keys */}
            <div className="card overflow-hidden mb-8">
                <div className="px-5 py-3 border-b border-border text-sm font-medium">keys</div>
                {busy ? (
                    <div className="p-6 text-white/50 text-sm">loading…</div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead className="text-white/50 text-xs uppercase tracking-wider">
                                <tr>
                                    <th className="text-left px-5 py-2">code</th>
                                    <th className="text-left px-5 py-2">plan</th>
                                    <th className="text-left px-5 py-2">owner</th>
                                    <th className="text-left px-5 py-2">hwid</th>
                                    <th className="text-left px-5 py-2">expires</th>
                                    <th className="text-left px-5 py-2">status</th>
                                    <th className="px-5 py-2"></th>
                                </tr>
                            </thead>
                            <tbody>
                                {keys.map(k => {
                                    const st = statusOf(k);
                                    return (
                                        <tr key={k.id} className="border-t border-border">
                                            <td className="px-5 py-2 font-mono text-xs">{k.key_code}</td>
                                            <td className="px-5 py-2">{k.plan}</td>
                                            <td className="px-5 py-2">{k.owner || <span className="text-white/40">—</span>}</td>
                                            <td className="px-5 py-2 font-mono text-xs">
                                                {k.hwid ? k.hwid.slice(0, 16) + '…' : <span className="text-white/40">—</span>}
                                            </td>
                                            <td className="px-5 py-2">{k.expires_at || <span className="text-accent">lifetime</span>}</td>
                                            <td className="px-5 py-2"><span className={`pill ${st.c}`}>{st.t}</span></td>
                                            <td className="px-5 py-2 text-right whitespace-nowrap">
                                                {k.hwid && (
                                                    <button className="btn mr-1" onClick={() => resetHwid(k.id)} title="reset hwid">
                                                        <RotateCcw size={12} />
                                                    </button>
                                                )}
                                                {k.revoked
                                                    ? <button className="btn mr-1" onClick={() => revoke(k.id, true)}>unrevoke</button>
                                                    : <button className="btn btn-red mr-1" onClick={() => revoke(k.id)}><Ban size={12}/></button>}
                                                <button className="btn btn-red" onClick={() => del(k.id)}><Trash2 size={12}/></button>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* users */}
            <div className="card overflow-hidden mb-8">
                <div className="px-5 py-3 border-b border-border text-sm font-medium">users</div>
                {busy ? (
                    <div className="p-6 text-white/50 text-sm">loading…</div>
                ) : (
                    <table className="w-full text-sm">
                        <thead className="text-white/50 text-xs uppercase tracking-wider">
                            <tr>
                                <th className="text-left px-5 py-2">id</th>
                                <th className="text-left px-5 py-2">username</th>
                                <th className="text-left px-5 py-2">email</th>
                                <th className="text-left px-5 py-2">role</th>
                                <th className="text-left px-5 py-2">keys</th>
                                <th className="text-left px-5 py-2">joined</th>
                            </tr>
                        </thead>
                        <tbody>
                            {users.map(u => (
                                <tr key={u.id} className="border-t border-border">
                                    <td className="px-5 py-2 font-mono text-xs">{u.id}</td>
                                    <td className="px-5 py-2">{u.username}</td>
                                    <td className="px-5 py-2 text-white/60">{u.email}</td>
                                    <td className="px-5 py-2">
                                        {u.is_admin
                                            ? <span className="pill border-accent text-accent">admin</span>
                                            : <span className="pill border-border text-white/50">user</span>}
                                    </td>
                                    <td className="px-5 py-2">{u.keys_count}</td>
                                    <td className="px-5 py-2 text-white/60">{u.created_at}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
        </div>
    );
}

// ── admin order row ────────────────────────────────────────────────
function OrderAdminRow({ o, onApprove, onReject, busy }) {
    const STATUS_CLS = {
        pending:         'border-border text-white/50',
        awaiting_review: 'border-accent text-accent',
        approved:        'border-good text-good',
        rejected:        'border-danger text-danger',
        expired:         'border-border text-white/40',
    };
    const cls = STATUS_CLS[o.status] || 'border-border text-white/40';
    const canAct = o.status === 'pending' || o.status === 'awaiting_review';

    return (
        <tr className="border-t border-border align-top">
            <td className="px-5 py-2 font-mono text-xs whitespace-nowrap">
                {o.reference || '—'}
            </td>
            <td className="px-5 py-2">{o.username}</td>
            <td className="px-5 py-2">{o.plan}</td>
            <td className="px-5 py-2 text-accent">${Number(o.amount).toFixed(2)}</td>
            <td className="px-5 py-2 max-w-[260px]">
                <div className="text-xs text-white/70 break-words font-mono whitespace-pre-wrap">
                    {o.proof || <span className="text-white/30">—</span>}
                </div>
            </td>
            <td className="px-5 py-2">
                <span className={`pill ${cls}`}>{o.status}</span>
                {o.key_code && (
                    <div className="font-mono text-[11px] mt-1 text-accent">{o.key_code}</div>
                )}
                {o.rejected_reason && (
                    <div className="text-[11px] text-white/40 mt-1">{o.rejected_reason}</div>
                )}
            </td>
            <td className="px-5 py-2 text-xs text-white/50 whitespace-nowrap">
                {o.created_at}
            </td>
            <td className="px-5 py-2 text-right whitespace-nowrap">
                {canAct ? (
                    <>
                        <button className="btn btn-acc mr-1" disabled={busy}
                                onClick={onApprove} title="approve & issue key">
                            <Check size={12} /> approve
                        </button>
                        <button className="btn btn-red" disabled={busy}
                                onClick={onReject} title="reject">
                            <X size={12} />
                        </button>
                    </>
                ) : (
                    <span className="text-white/30 text-xs">—</span>
                )}
            </td>
        </tr>
    );
}
