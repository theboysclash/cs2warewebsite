import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import { LogOut, ShieldCheck, User } from 'lucide-react';

function link({ isActive }) {
    return [
        'px-3 py-1.5 text-sm rounded-sm',
        isActive
            ? 'text-accent bg-bgalt'
            : 'text-white/70 hover:text-white hover:bg-bgalt',
    ].join(' ');
}

export default function Navbar() {
    const { user, logout } = useAuth();
    const nav = useNavigate();

    async function handleLogout() {
        await logout();
        nav('/');
    }

    return (
        <header className="sticky top-0 z-40 border-b border-border bg-bg/90 backdrop-blur">
            <div className="max-w-6xl mx-auto px-4 h-14 flex items-center gap-6">
                <NavLink to="/" className="flex items-center gap-2 font-mono text-accent text-lg font-semibold tracking-wide">
                    <span className="inline-block w-2 h-2 bg-accent"></span>
                    cs2ware
                </NavLink>

                <nav className="flex items-center gap-1 ml-4">
                    <NavLink to="/"        className={link} end>home</NavLink>
                    <NavLink to="/buy"     className={link}>buy</NavLink>
                    {user && <NavLink to="/dashboard" className={link}>dashboard</NavLink>}
                    {user?.is_admin && <NavLink to="/admin" className={link}>admin</NavLink>}
                </nav>

                <div className="ml-auto flex items-center gap-2">
                    {!user && (
                        <>
                            <NavLink to="/login"    className="btn">sign in</NavLink>
                            <NavLink to="/register" className="btn btn-acc">create account</NavLink>
                        </>
                    )}
                    {user && (
                        <>
                            <div className="hidden sm:flex items-center gap-2 text-sm text-white/70">
                                {user.is_admin
                                    ? <ShieldCheck size={16} className="text-accent" />
                                    : <User size={16} />}
                                <span className="font-mono">{user.username}</span>
                            </div>
                            <button className="btn" onClick={handleLogout}>
                                <LogOut size={14} /> sign out
                            </button>
                        </>
                    )}
                </div>
            </div>
        </header>
    );
}
