import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';

export default function Register() {
    const { register } = useAuth();
    const nav = useNavigate();

    const [u, setU] = useState('');
    const [e, setE] = useState('');
    const [p, setP] = useState('');
    const [err, setErr] = useState('');
    const [busy, setB]  = useState(false);

    async function onSubmit(ev) {
        ev.preventDefault();
        setErr(''); setB(true);
        try {
            await register(u, e, p);
            nav('/dashboard', { replace: true });
        } catch (ex) {
            setErr(ex?.response?.data?.error || 'registration failed');
        } finally { setB(false); }
    }

    return (
        <div className="max-w-sm mx-auto px-4 py-20">
            <div className="card p-6">
                <div className="text-xl font-medium mb-1">create account</div>
                <div className="text-xs text-white/50 mb-6">
                    your purchases and keys will live here.
                </div>

                <form onSubmit={onSubmit} className="space-y-3">
                    <div>
                        <label className="label">username</label>
                        <input className="input" autoFocus value={u} onChange={ev => setU(ev.target.value)} />
                    </div>
                    <div>
                        <label className="label">email</label>
                        <input className="input" type="email" value={e} onChange={ev => setE(ev.target.value)} />
                    </div>
                    <div>
                        <label className="label">password (6+ chars)</label>
                        <input className="input" type="password" value={p} onChange={ev => setP(ev.target.value)} />
                    </div>

                    {err && <div className="text-danger text-sm">{err}</div>}

                    <button className="btn btn-acc w-full" disabled={busy}>
                        {busy ? 'creating…' : 'create account'}
                    </button>
                </form>

                <div className="mt-4 text-sm text-white/60">
                    already have one? <Link to="/login" className="text-accent">sign in</Link>
                </div>
            </div>
        </div>
    );
}
