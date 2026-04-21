import axios from 'axios';

// Resolved at build time by Vite. When set (e.g. in Vercel), requests
// go cross-origin to the real backend; otherwise we hit the dev proxy.
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

const api = axios.create({
    baseURL: API_BASE ? `${API_BASE}/api` : '/api',
    timeout: 15000,
});

export const API_URL = API_BASE;

// ── persistent token (localStorage → every request) ──
const LS_KEY = 'cs2ware.token';

export function getToken() { return localStorage.getItem(LS_KEY) || ''; }
export function setToken(t) {
    if (t) localStorage.setItem(LS_KEY, t);
    else   localStorage.removeItem(LS_KEY);
}

api.interceptors.request.use(cfg => {
    const tok = getToken();
    if (tok) cfg.headers.Authorization = `Bearer ${tok}`;
    return cfg;
});

api.interceptors.response.use(
    r => r,
    err => {
        // Only wipe the session for actually-invalid tokens, not on
        // unrelated 401s (e.g. bad login).
        const e = err?.response?.data?.error;
        if (err?.response?.status === 401 && ['bad_token', 'session_revoked', 'session_expired'].includes(e)) {
            setToken('');
        }
        return Promise.reject(err);
    },
);

export default api;
