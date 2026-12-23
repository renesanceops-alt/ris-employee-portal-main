"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { BRANDING, DEMO_ACCOUNTS, IS_DEMO_MODE } from "@/lib/branding";

export default function Homepage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [time, setTime] = useState("");
  const router = useRouter();
  const supabase = createClient();

  // Live Arcade HUD Clock
  useEffect(() => {
    const updateClock = () => {
      setTime(new Date().toLocaleTimeString("en-US", { hour12: false }));
    };
    updateClock();
    const interval = setInterval(updateClock, 1000);
    return () => clearInterval(interval);
  }, []);

  // Check if user is already logged in
  useEffect(() => {
    const checkUser = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session?.user?.email) {
        router.push("/portal");
      }
    };
    checkUser();
  }, [router, supabase]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const cleanInput = username.trim().toLowerCase();
    const isEmployee = !cleanInput.includes("@");
    const finalEmail = isEmployee ? `${cleanInput}@rispayroll.local` : cleanInput;

    const { error } = await supabase.auth.signInWithPassword({
      email: finalEmail,
      password: password,
    });

    if (error) {
      setError("ACCESS DENIED // INVALID USERNAME OR PASSWORD");
      setLoading(false);
    } else {
      router.push("/portal");
      router.refresh();
    }
  };

  const handleDemoLogin = async (target: "superadmin" | "employee") => {
    setLoading(true);
    setError(null);
    const creds = DEMO_ACCOUNTS[target];
    const { error } = await supabase.auth.signInWithPassword({
      email: creds.email,
      password: creds.password,
    });

    if (error) {
      setError("DEMO LOGIN UNAVAILABLE // SEED DEMO DATABASE FIRST");
      setLoading(false);
    } else {
      router.push("/portal");
      router.refresh();
    }
  };

  return (
    <div className="relative min-h-screen flex flex-col justify-between bg-[#090514] text-[#F8F7FF] overflow-hidden selection:bg-[#FF2A85] selection:text-white">
      {/* Ambient Glowing Orbs */}
      <div className="pointer-events-none fixed -top-36 -left-36 h-[520px] w-[520px] rounded-full bg-[#FF2A85]/20 blur-[140px] animate-pulse-glow z-0" />
      <div className="pointer-events-none fixed -bottom-36 -right-36 h-[520px] w-[520px] rounded-full bg-[#00F5D4]/20 blur-[140px] animate-pulse-glow z-0" />

      {/* Moving 3D Synthwave Floor Grid */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 h-[55vh] overflow-hidden z-0 opacity-65">
        <div
          className="w-[200%] -ml-[50%] h-[200%] animate-grid-scroll"
          style={{
            backgroundSize: "48px 48px",
            backgroundImage:
              "linear-gradient(to right, rgba(0, 245, 212, 0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 42, 133, 0.25) 1px, transparent 1px)",
          }}
        />
        {/* Horizon Fade Mask */}
        <div className="absolute inset-0 bg-gradient-to-t from-transparent via-[#090514]/60 to-[#090514]" />
      </div>

      {/* Top Arcade HUD Bar with Scrolling Marquee */}
      <header className="relative z-20 border-b border-[#00F5D4]/25 bg-[#090514]/85 backdrop-blur-md px-4 sm:px-6 py-3 flex items-center justify-between gap-4 text-xs font-mono">
        <div className="flex items-center gap-2.5 text-[#00F5D4] tracking-wider shrink-0">
          <span className="h-2.5 w-2.5 rounded-full bg-[#00F5D4] animate-ping absolute opacity-75" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#00F5D4] relative shadow-[0_0_10px_#00F5D4]" />
          <span className="font-bold">{BRANDING.hubBadge}</span>
        </div>

        {/* Continuous Scrolling Ticker */}
        <div className="hidden md:block flex-1 overflow-hidden max-w-2xl mx-auto border-x border-white/10 px-2">
          <div className="animate-marquee text-[#FFB800] tracking-widest uppercase">
            <span className="mx-6">
              ★ {BRANDING.portalName.toUpperCase()} • SHIFTS • OVERTIME • ABSENCES • PAYSLIPS ★
            </span>
            <span className="mx-6">
              ★ {BRANDING.portalName.toUpperCase()} • SHIFTS • OVERTIME • ABSENCES • PAYSLIPS ★
            </span>
          </div>
        </div>

        <div className="text-[#F8F7FF] bg-[#130B29] border border-[#FF2A85]/60 px-3 py-1 rounded shadow-[2px_2px_0px_#FF2A85] shrink-0">
          {time || "00:00:00"}
        </div>
      </header>

      {/* Main Split Stage */}
      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 lg:py-10 flex flex-col justify-center lg:grid lg:grid-cols-12 gap-6 lg:gap-12 items-center">
        {/* Left Column: Oversized Retro Hero (compact on mobile so Sign In sits center-screen) */}
        <section className="w-full lg:col-span-7 space-y-2 lg:space-y-6 text-center lg:text-left">
          <div className="hidden lg:inline-flex items-center gap-2 bg-[#FF2A85]/15 border border-[#FF2A85] text-[#FF2A85] font-mono text-xs px-3.5 py-1.5 rounded-sm uppercase tracking-widest shadow-[0_0_15px_rgba(255,42,133,0.3)]">
            <span className="animate-pulse">▶</span>
            <span>Workforce Command Center</span>
          </div>

          <h1 className="font-display font-black uppercase tracking-[-0.04em] leading-[0.95] lg:leading-[0.86] text-4xl sm:text-5xl lg:text-[clamp(3.8rem,8.8vw,7.5rem)] select-none">
            <span className="inline lg:block text-[#F8F7FF] drop-shadow-[0_0_30px_rgba(255,42,133,0.45)] mr-2 lg:mr-0">
              {BRANDING.shortCode}
            </span>
            <span
              className="inline lg:block text-transparent drop-shadow-[0_0_18px_rgba(0,245,212,0.45)] mr-2 lg:mr-0"
              style={{ WebkitTextStroke: "1.5px #00F5D4" }}
            >
              TEAM
            </span>
            <span className="inline lg:block text-[#00F5D4] drop-shadow-[3px_3px_0px_#FF2A85] lg:drop-shadow-[5px_5px_0px_#FF2A85]">
              PORTAL.
            </span>
          </h1>

          <p className="text-[#A89ED4] max-w-lg mx-auto lg:mx-0 text-sm sm:text-base md:text-lg leading-relaxed">
            One login for everything you need at{" "}
            <span className="text-[#00F5D4] font-semibold">
              {BRANDING.companyShort}
            </span>
            .
          </p>

          {/* Interactive Neon Module Cards (Desktop only — hidden on mobile so Sign In stays centered) */}
          <div className="hidden lg:grid grid-cols-3 gap-4 pt-2 max-w-xl">
            <div className="group bg-[#130B29]/90 backdrop-blur-sm border border-[#00F5D4]/35 hover:border-[#00F5D4] p-4 rounded transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_0_20px_rgba(0,245,212,0.3)]">
              <div className="font-mono text-[11px] text-[#8E84B8] uppercase">
                Module 01
              </div>
              <div className="font-display font-extrabold text-base sm:text-lg text-[#00F5D4] mt-0.5">
                TIME &amp; OT
              </div>
            </div>

            <div className="group bg-[#130B29]/90 backdrop-blur-sm border border-[#FF2A85]/35 hover:border-[#FF2A85] p-4 rounded transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_0_20px_rgba(255,42,133,0.3)]">
              <div className="font-mono text-[11px] text-[#8E84B8] uppercase">
                Module 02
              </div>
              <div className="font-display font-extrabold text-base sm:text-lg text-[#FF2A85] mt-0.5">
                ABSENCES
              </div>
            </div>

            <div className="group bg-[#130B29]/90 backdrop-blur-sm border border-[#FFB800]/35 hover:border-[#FFB800] p-4 rounded transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_0_20px_rgba(255,184,0,0.3)]">
              <div className="font-mono text-[11px] text-[#8E84B8] uppercase">
                Module 03
              </div>
              <div className="font-display font-extrabold text-base sm:text-lg text-[#FFB800] mt-0.5">
                RECORDS
              </div>
            </div>
          </div>
        </section>

        {/* Right Column: Glowing Arcade Login Cabinet */}
        <section className="w-full max-w-md lg:max-w-none lg:col-span-5 relative">
          {/* Outer Breathing Neon Aura */}
          <div className="pointer-events-none absolute -inset-1.5 rounded-2xl bg-gradient-to-r from-[#00F5D4] via-[#FF2A85] to-[#FFB800] opacity-30 blur-lg animate-pulse-glow" />

          <div className="relative bg-[#130B29]/95 backdrop-blur-md border-2 border-[#00F5D4] rounded-xl p-6 sm:p-8 shadow-[6px_6px_0px_#FF2A85] sm:shadow-[8px_8px_0px_#FF2A85]">
            <div className="mb-5 sm:mb-6 border-b border-white/10 pb-4 flex items-center justify-between">
              <div>
                <p className="font-mono text-xs text-[#00F5D4] tracking-wider mb-1">
                  &gt; INSERT_CREDENTIALS
                </p>
                <h2 className="font-display font-black text-2xl sm:text-3xl uppercase tracking-tight text-white">
                  Employee Sign In
                </h2>
              </div>
              <span className="h-3 w-3 rounded-full bg-[#FF2A85] animate-pulse shadow-[0_0_12px_#FF2A85]" />
            </div>

            {error && (
              <div className="mb-5 p-3.5 rounded bg-[#FF2A85]/15 border-2 border-[#FF2A85] text-[#FF2A85] font-mono text-xs text-center font-bold tracking-wide shadow-[3px_3px_0px_#FF2A85]">
                ⚠ {error}
              </div>
            )}

            {IS_DEMO_MODE && (
              <div className="mb-5 rounded-lg border border-[#00F5D4]/40 bg-[#090514]/80 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#00F5D4]">
                    Interactive Portfolio Demo
                  </span>
                  <span className="rounded bg-[#FFB800]/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#FFB800]">
                    1-CLICK ACCESS
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleDemoLogin("superadmin")}
                    className="h-10 rounded bg-[#00F5D4] px-3 text-xs font-extrabold uppercase tracking-wide text-[#090514] hover:bg-[#42ffea] transition disabled:opacity-50 cursor-pointer"
                  >
                    Try as SuperAdmin
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleDemoLogin("employee")}
                    className="h-10 rounded border border-[#FF2A85] bg-[#FF2A85]/15 px-3 text-xs font-extrabold uppercase tracking-wide text-[#F8F7FF] hover:bg-[#FF2A85]/30 transition disabled:opacity-50 cursor-pointer"
                  >
                    Try as Employee
                  </button>
                </div>
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4 sm:space-y-5">
              <div>
                <label className="block font-mono text-xs font-bold text-[#9B91C7] uppercase tracking-wider mb-2">
                  Username or Admin Email
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={BRANDING.placeholderUsername}
                  className="w-full h-12 bg-[#090514] border border-[#8E84B8]/40 rounded px-4 text-base sm:text-sm font-mono text-white placeholder-[#8E84B8]/40 focus:outline-none focus:border-[#00F5D4] focus:shadow-[0_0_15px_rgba(0,245,212,0.35)] transition-all"
                  required
                />
              </div>

              <div>
                <label className="block font-mono text-xs font-bold text-[#9B91C7] uppercase tracking-wider mb-2">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full h-12 bg-[#090514] border border-[#8E84B8]/40 rounded px-4 pr-16 text-base sm:text-sm font-mono text-white placeholder-[#8E84B8]/40 focus:outline-none focus:border-[#00F5D4] focus:shadow-[0_0_15px_rgba(0,245,212,0.35)] transition-all"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 px-2 py-1 font-mono text-xs font-bold text-[#00F5D4] hover:text-[#FFB800] transition cursor-pointer"
                  >
                    {showPassword ? "HIDE" : "SHOW"}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="group relative overflow-hidden w-full h-12 sm:h-13 mt-2 bg-[#00F5D4] hover:bg-[#42ffea] text-[#090514] font-display font-black text-base sm:text-lg uppercase tracking-wider rounded shadow-[4px_4px_0px_#FFB800] hover:shadow-[0_0_25px_rgba(0,245,212,0.6),4px_4px_0px_#FFB800] active:translate-x-[2px] active:translate-y-[2px] active:shadow-[2px_2px_0px_#FFB800] transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {/* Hover Light Sweep */}
                <span className="pointer-events-none absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-700 bg-gradient-to-r from-transparent via-white/50 to-transparent" />
                <span className="relative">
                  {loading ? "AUTHENTICATING..." : "SIGN IN →"}
                </span>
              </button>
            </form>
          </div>
        </section>
      </main>

      {/* Bottom Footer */}
      <footer className="relative z-10 border-t border-white/10 bg-[#090514]/85 backdrop-blur-md px-6 py-4 text-xs font-mono text-[#8E84B8] flex flex-col sm:flex-row justify-between items-center gap-2">
        <span>
          {`${BRANDING.portalName.toUpperCase()} // ${
            IS_DEMO_MODE ? "PORTFOLIO DEMO SANDBOX" : "AUTHORIZED PERSONNEL ONLY"
          }`}
        </span>
        <span className="text-[#00F5D4] animate-pulse">PRESS ENTER TO START</span>
      </footer>
    </div>
  );
}