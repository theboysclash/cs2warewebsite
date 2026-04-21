import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';

export default function Login() {
    const { login } = useAuth();
    const nav = useNavigate();
    const [sp] = useSearchParams();
    const next = sp.get('next') || '/dashboard';

    const [u, setU]   = useState('');
    const [p, setP]   = useState('');
    const [err, setE] = useState('');
    const [busy, setB]= useState(false);

    async function onSubmit(e) {
        e.preventDefault();
        setE(''); setB(true);
        try {
            await login(u, p);
            nav(next, { replace: true });
        } catch (ex) {
            setE(ex?.response?.data?.error || 'login failed');
        } finally { setB(false); }
    }

    return (
        <div className="max-w-sm mx-auto px-4 py-20">
            <div className="card p-6">
                <div className="text-xl font-medium mb-1">sign in</div>
                <div className="text-xs text-white/50 mb-6">you'll stay signed in on this browser.</div>

                <form onSubmit={onSubmit} className="space-y-3">
                    <div>
                        <label className="label">username or email</label>
                        <input className="input" autoFocus value={u} onChange={e => setU(e.target.value)} />
                    </div>
                    <div>
                        <label className="label">password</label>
                        <input className="input" type="password" value={p} onChange={e => setP(e.target.value)} />
                    </div>

                    {err && <div className="text-danger text-sm">{err}</div>}

                    <button className="btn btn-acc w-full" disabled={busy}>
                        {busy ? 'signing in…' : 'sign in'}
                    </button>
                </form>

                <div className="mt-4 text-sm text-white/60">
                    no account? <Link to="/register" className="text-accent">create one</Link>
                </div>
            </div>
        </div>
    );
}
