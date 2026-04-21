import { Link } from 'react-router-dom';
import { Crosshair, Cpu, KeyRound, ShieldCheck, Zap, Eye } from 'lucide-react';

const FEATURES = [
    { i: Crosshair,   t: 'Precise aim',     d: 'FOV-bound aimbot with hotkey, smoothing, body-aim, and low-HP auto body override.' },
    { i: Eye,         t: 'Clean visuals',   d: 'Box / skeleton / health / distance ESP, spectator list, planted-bomb timer, 2D radar.' },
    { i: Zap,         t: 'Utility',         d: 'Bunny-hop, no-flash, no-recoil compensation, visibility raycasts.' },
    { i: Cpu,         t: 'Skin changer',    d: 'Live paint-kit, seed, wear, stat-trak, knife & glove model swap.' },
    { i: ShieldCheck, t: 'HWID-locked keys',d: 'Every license is bound to your machine on first login. No sharing, no abuse.' },
    { i: KeyRound,    t: 'Loader + session',d: 'One-time sign in from the loader, stays authenticated until you sign out.' },
];

export default function Home() {
    return (
        <div className="max-w-6xl mx-auto px-4 py-14">
            {/* ── hero ── */}
            <section className="grid md:grid-cols-2 gap-10 items-center">
                <div>
                    <div className="inline-block font-mono text-xs tracking-widest text-accent mb-4 border border-border px-2 py-1">
                        build 2026.04  —  stable
                    </div>
                    <h1 className="text-5xl font-semibold leading-tight">
                        <span className="text-accent">cs2ware</span>
                        <br/>the gamesense-style kit for CS2.
                    </h1>
                    <p className="mt-5 text-white/70 max-w-lg">
                        Hand-crafted aim, visuals, utility and a proper skin changer —
                        delivered through a hardware-locked loader so your license stays yours.
                    </p>
                    <div className="mt-8 flex gap-3">
                        <Link to="/buy"      className="btn btn-acc px-6 py-3">view plans</Link>
                        <Link to="/register" className="btn px-6 py-3">create account</Link>
                    </div>
                </div>

                <div className="card p-6 font-mono text-xs leading-6 text-white/80">
                    <div className="text-accent mb-2">// cs2ware.status</div>
                    {`{
  "build":    "2026.04.20",
  "status":   "online",
  "features": [
    "aimbot", "esp", "skin_changer",
    "bhop",   "no_flash", "no_recoil"
  ],
  "licensing": {
    "model":     "hwid-locked",
    "plans":     ["day", "week", "month", "lifetime"],
    "transfer":  "self-service 1x / 24h"
  }
}`}
                </div>
            </section>

            {/* ── features grid ── */}
            <section className="mt-20">
                <div className="text-xs uppercase tracking-wider text-white/40 mb-4">what's inside</div>
                <div className="grid md:grid-cols-3 gap-4">
                    {FEATURES.map(({ i: Icon, t, d }) => (
                        <div key={t} className="card p-5">
                            <Icon size={20} className="text-accent mb-3" />
                            <div className="font-medium">{t}</div>
                            <div className="text-sm text-white/60 mt-1">{d}</div>
                        </div>
                    ))}
                </div>
            </section>

            {/* ── cta ── */}
            <section className="mt-20 card p-8 flex flex-col md:flex-row items-center justify-between gap-4">
                <div>
                    <div className="text-xl font-medium">ready to go?</div>
                    <div className="text-white/60 text-sm">
                        pick a plan, the key is issued to your account instantly.
                    </div>
                </div>
                <Link to="/buy" className="btn btn-acc px-6 py-3">buy a key</Link>
            </section>
        </div>
    );
}
