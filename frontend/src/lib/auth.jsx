import { createContext, useContext, useEffect, useState } from 'react';
import api, { getToken, setToken } from './api.js';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    // On mount: if we have a stored token, try /auth/me to stay signed in.
    useEffect(() => {
        let cancelled = false;
        async function boot() {
            if (!getToken()) { setLoading(false); return; }
            try {
                const { data } = await api.get('/auth/me');
                if (!cancelled) setUser(data.user);
            } catch { /* api interceptor wipes the token */ }
            finally { if (!cancelled) setLoading(false); }
        }
        boot();
        return () => { cancelled = true; };
    }, []);

    async function login(username, password) {
        const { data } = await api.post('/auth/login', { username, password });
        setToken(data.token);
        setUser(data.user);
        return data.user;
    }

    async function register(username, email, password) {
        const { data } = await api.post('/auth/register', { username, email, password });
        setToken(data.token);
        setUser(data.user);
        return data.user;
    }

    async function logout() {
        try { await api.post('/auth/logout'); } catch {}
        setToken('');
        setUser(null);
    }

    return (
        <AuthCtx.Provider value={{ user, loading, login, register, logout, setUser }}>
            {children}
        </AuthCtx.Provider>
    );
}

export function useAuth() {
    const ctx = useContext(AuthCtx);
    if (!ctx) throw new Error('useAuth outside <AuthProvider>');
    return ctx;
}
