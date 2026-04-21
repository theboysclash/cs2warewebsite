import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { Check, Copy, ExternalLink, X, Loader2, CheckCircle2 } from 'lucide-react';

const PERKS = [
    'aimbot + body-aim',
    'full esp suite',
    'skin changer',
    'bhop + no-flash',
    'hwid-locked licence',
    'auto-login loader',
];

export default function Buy() {
    const { user } = useAuth();
    const nav = useNavigate();

    const [plans, setPlans]   = useState([]);
    const [busy, setBusy]     = useState('');
    const [err, setErr]       = useState('');
    const [order, setOrder]   = useState(null);     // active payment modal
    const [submitted, setSub] = useState(null);     // banner after submit

    useEffect(() => {
        api.get('/keys/plans').then(r => setPlans(r.data.plans));
    }, []);

    async function startPurchase(id) {
        if (!user) { nav('/login?next=/buy'); return; }
        setBusy(id); setErr(''); setSub(null);
        try {
            const { data } = await api.post('/keys/purchase/start', { plan: id });
            setOrder(data);
        } catch (ex) {
            setErr(ex?.response?.data?.error || 'could not start order');
        } finally { setBusy(''); }
    }

    return (
        <div className="max-w-5xl mx-auto px-4 py-12">
            <div className="text-xs uppercase tracking-wider text-white/40">pricing</div>
            <h2 className="text-3xl font-medium mt-1">pick a plan</h2>
            <p className="text-white/60 text-sm mt-2">
                all prices in USD. payments are handled via{' '}
                <span className="text-accent">cash app</span> — once approved, your key
                lands on your dashboard automatically.
            </p>

            {err && <div className="mt-6 p-3 card text-danger text-sm">{err}</div>}

            {submitted && (
                <div className="mt-6 card p-5 border-accent">
                    <div className="flex items-center gap-2 text-accent font-medium">
                        <CheckCircle2 size={16} /> payment submitted for review
                    </div>
                    <div className="text-sm text-white/70 mt-1">
                        reference <span className="font-mono text-white">{submitted.reference}</span>.
                        keys are usually issued within a few minutes. watch your{' '}
                        <Link to="/dashboard" className="text-accent underline">dashboard</Link>.
                    </div>
                </div>
            )}

            <div className="grid md:grid-cols-4 gap-4 mt-8">
                {plans.map(p => {
                    const highlight = p.id === 'month';
                    return (
                        <div key={p.id}
                             className={`card p-6 flex flex-col ${highlight ? 'border-accent' : ''}`}>
                            <div className="text-xs uppercase tracking-wider text-white/50">{p.label}</div>
                            <div className="mt-2 text-3xl font-semibold">
                                <span className="text-accent">${p.price.toFixed(2)}</span>
                            </div>
                            <div className="text-xs text-white/50 mt-1">
                                {p.days ? `valid for ${p.days} day${p.days > 1 ? 's' : ''}` : 'never expires'}
                            </div>

                            <ul className="mt-5 space-y-1.5 text-sm text-white/70">
                                {PERKS.map(t => (
                                    <li key={t} className="flex items-center gap-2">
                                        <Check size={14} className="text-accent" /> {t}
                                    </li>
                                ))}
                            </ul>

                            <button
                                className={`mt-6 btn ${highlight ? 'btn-acc' : ''}`}
                                disabled={busy === p.id}
                                onClick={() => startPurchase(p.id)}>
                                {busy === p.id ? 'starting…' :
                                 user ? 'buy now' : 'sign in to buy'}
                            </button>
                        </div>
                    );
                })}
            </div>

            {order && (
                <PaymentModal
                    order={order}
                    onClose={() => setOrder(null)}
                    onSubmitted={(o) => { setOrder(null); setSub(o); }}
                />
            )}
        </div>
    );
}

// ── Cash App payment modal ──────────────────────────────────────────
function PaymentModal({ order, onClose, onSubmitted }) {
    const [proof, setProof] = useState('');
    const [busy, setBusy]   = useState('');
    const [err, setErr]     = useState('');

    async function markPaid() {
        if (!proof.trim()) {
            setErr('paste the transaction note or a screenshot link first');
            return;
        }
        setBusy('submit'); setErr('');
        try {
            await api.post(`/keys/purchase/${order.order_id}/mark-paid`, { proof });
            onSubmitted(order);
        } catch (ex) {
            setErr(ex?.response?.data?.error || 'failed to submit');
        } finally { setBusy(''); }
    }
    async function cancel() {
        setBusy('cancel');
        try   { await api.post(`/keys/purchase/${order.order_id}/cancel`); }
        catch {}
        onClose();
    }

    function copy(v) {
        navigator.clipboard.writeText(v);
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
             onClick={onClose}>
            <div className="card max-w-md w-full p-6" onClick={e => e.stopPropagation()}>
                <div className="flex items-start justify-between">
                    <div>
                        <div className="text-xs uppercase tracking-wider text-white/40">payment</div>
                        <h3 className="text-xl font-medium mt-1">pay with cash app</h3>
                    </div>
                    <button className="text-white/40 hover:text-white" onClick={cancel}
                            title="cancel order">
                        <X size={18} />
                    </button>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
                    <Kv k="plan"   v={order.plan_label} />
                    <Kv k="amount" v={`$${order.amount.toFixed(2)}`} emphasis />
                </div>

                <div className="mt-5">
                    <div className="label">step 1 — send payment</div>
                    <a className="btn btn-acc w-full mt-1"
                       href={order.cashapp_url}
                       target="_blank" rel="noreferrer">
                        <ExternalLink size={14} />
                        pay ${order.amount.toFixed(2)} to ${order.cashapp_handle}
                    </a>
                    <p className="text-xs text-white/50 mt-2 leading-relaxed">
                        opens cash app with the amount pre-filled. paste the reference below
                        into the <span className="text-white">"for"</span> note field on the payment screen
                        so we can match your payment.
                    </p>
                </div>

                <div className="mt-5">
                    <div className="label">step 2 — include this reference in the note</div>
                    <div className="flex gap-2 mt-1">
                        <code className="flex-1 input font-mono text-accent select-all">
                            {order.reference}
                        </code>
                        <button className="btn" onClick={() => copy(order.reference)} title="copy">
                            <Copy size={14} />
                        </button>
                    </div>
                </div>

                <div className="mt-5">
                    <label className="label">step 3 — paste proof</label>
                    <textarea className="input font-mono min-h-[72px]"
                              placeholder="paste the cash app transaction note / screenshot link / last 4 digits of txn id"
                              value={proof} onChange={e => setProof(e.target.value)} />
                    <p className="text-xs text-white/40 mt-1">
                        we verify manually. usually within a few minutes.
                    </p>
                </div>

                {err && <div className="mt-3 text-danger text-sm">{err}</div>}

                <div className="mt-5 flex gap-2">
                    <button className="btn btn-acc flex-1"
                            disabled={busy === 'submit'}
                            onClick={markPaid}>
                        {busy === 'submit'
                            ? <><Loader2 size={14} className="animate-spin" /> submitting…</>
                            : 'i paid, submit for review'}
                    </button>
                    <button className="btn" onClick={cancel} disabled={busy === 'cancel'}>
                        cancel
                    </button>
                </div>
            </div>
        </div>
    );
}

function Kv({ k, v, emphasis }) {
    return (
        <div className="card p-3">
            <div className="text-[11px] uppercase tracking-wider text-white/40">{k}</div>
            <div className={`mt-1 ${emphasis ? 'text-accent text-lg font-medium' : ''}`}>{v}</div>
        </div>
    );
}
