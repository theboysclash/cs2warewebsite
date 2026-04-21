import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './lib/auth.jsx';
import Navbar from './components/Navbar.jsx';
import Protected from './components/Protected.jsx';

import Home      from './pages/Home.jsx';
import Login     from './pages/Login.jsx';
import Register  from './pages/Register.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Buy       from './pages/Buy.jsx';
import Admin     from './pages/Admin.jsx';

export default function App() {
    return (
        <AuthProvider>
            <BrowserRouter>
                <div className="min-h-full flex flex-col">
                    <Navbar />
                    <main className="flex-1">
                        <Routes>
                            <Route path="/"         element={<Home />} />
                            <Route path="/login"    element={<Login />} />
                            <Route path="/register" element={<Register />} />
                            <Route path="/buy"      element={<Buy />} />
                            <Route path="/dashboard"
                                   element={<Protected><Dashboard /></Protected>} />
                            <Route path="/admin"
                                   element={<Protected admin><Admin /></Protected>} />
                        </Routes>
                    </main>
                    <footer className="border-t border-border text-xs text-white/40 py-4 text-center">
                        cs2ware &middot; licensing platform
                    </footer>
                </div>
            </BrowserRouter>
        </AuthProvider>
    );
}
