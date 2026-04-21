import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';

export default function Protected({ admin = false, children }) {
    const { user, loading } = useAuth();
    const loc = useLocation();

    if (loading) {
        return (
            <div className="h-[60vh] flex items-center justify-center text-white/40 text-sm">
                restoring session…
            </div>
        );
    }

    if (!user) {
        return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
    }
    if (admin && !user.is_admin) {
        return <Navigate to="/dashboard" replace />;
    }
    return children;
}
