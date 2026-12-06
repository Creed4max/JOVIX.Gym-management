import React, { useEffect, useState } from 'react';
import { BarChart3, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { LOGIN_HERO_IMAGE } from '../types/gym';

export function LoginPage() {
  const { signInWithGoogle, signInWithPassword, setupLocalAdmin } = useAuth();
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const [mode, setMode] = useState<'signin' | 'setup'>('signin');
  const [authStatusLoaded, setAuthStatusLoaded] = useState(false);
  const [canSetupLocal, setCanSetupLocal] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    api
      .getAuthStatus()
      .then((res) => {
        if (!mounted) return;
        const allowSetup = !res.hasLocalAdmin && !res.hasEnvPasscode;
        setCanSetupLocal(allowSetup);
        if (allowSetup) {
          setMode('setup');
        } else if (res.adminEmailHint) {
          setEmail(res.adminEmailHint);
        }
        setAuthStatusLoaded(true);
      })
      .catch(() => {
        if (mounted) setAuthStatusLoaded(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Google sign-in was cancelled or failed. Please try again.'
      );
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'setup') {
        await setupLocalAdmin(name.trim(), email.trim(), password);
      } else {
        await signInWithPassword(email.trim(), password);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 grid grid-cols-1 lg:grid-cols-12">
      {/* Left Column: Architectural Strength Facility Photography */}
      <div className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between overflow-hidden border-r border-[#23252C] bg-[#0D0E11]">
        {!heroImgFailed ? (
          <img
            src={LOGIN_HERO_IMAGE}
            alt="IRONCORE minimalist concrete and steel strength facility"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#14161A] via-[#0D0E11] to-[#09090B]" />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/55 to-[#09090B]/30"
          aria-hidden="true"
        />

        {/* Top Brand Mark */}
        <div className="relative z-10 p-10 flex items-center gap-3">
          <div className="h-9 w-9 rounded-md bg-[#B8FF2C] text-[#09090B] flex items-center justify-center">
            <BarChart3 className="h-5 w-5 stroke-[2.5]" />
          </div>
          <span className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-wider text-white">
            IRONCORE
          </span>
        </div>

        {/* Bottom Editorial Statement */}
        <div className="relative z-10 p-10 max-w-xl space-y-6">
          <h1 className="font-[family-name:var(--font-display)] text-5xl xl:text-6xl font-bold tracking-tight text-white leading-[1.02] [text-wrap:balance]">
            Strength operations, engineered for daily precision.
          </h1>
          <p className="text-sm sm:text-base text-zinc-300 leading-relaxed max-w-md">
            Manage members, automate membership renewals, track floor attendance, and monitor monthly revenue from one unified database console.
          </p>
          <div className="grid grid-cols-3 gap-6 pt-4 border-t border-white/15">
            <div>
              <p className="font-mono text-lg font-semibold text-[#B8FF2C] tabular-nums">4 Tiers</p>
              <p className="text-xs text-zinc-400 mt-0.5">Automated expiry tracking</p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold text-white tabular-nums">Live Floor</p>
              <p className="text-xs text-zinc-400 mt-0.5">Check-in & duration logs</p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold text-white tabular-nums">CSV Ready</p>
              <p className="text-xs text-zinc-400 mt-0.5">Member & revenue exports</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Column: Admin Sign-In Console */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-14">
        <div className="w-full max-w-md mx-auto space-y-8">
          {/* Mobile Brand Header */}
          <div className="lg:hidden flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-md bg-[#B8FF2C] text-[#09090B] flex items-center justify-center">
              <BarChart3 className="h-4.5 w-4.5 stroke-[2.5]" />
            </div>
            <span className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-wider text-white">
              IRONCORE
            </span>
          </div>

          <div className="space-y-2">
            <h2 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight text-white">
              Admin Console Sign In
            </h2>
            <p className="text-sm text-zinc-400">
              Sign in with Google or manage the facility with password-protected admin credentials.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-lg border border-rose-500/30 bg-rose-950/30 text-sm text-rose-300"
            >
              {error}
            </div>
          )}

          {/* Primary Google Sign-In */}
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={googleSubmitting || submitting}
            className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-lg bg-[#B8FF2C] text-[#09090B] text-sm font-semibold hover:bg-[#c8ff57] disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF2C] focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090B]"
          >
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.48-1.7 4.35-5.27 4.35-3.17 0-5.76-2.63-5.76-5.88s2.59-5.88 5.76-5.88c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.15 14.69 3.2 12.17 3.2 7.11 3.2 3 7.31 3 12.55s4.11 9.35 9.17 9.35c5.29 0 8.8-3.72 8.8-8.95 0-.6-.06-1.06-.15-1.52l.53-.33Z"
              />
            </svg>
            <span>{googleSubmitting ? 'Signing in with Google...' : 'Continue with Google'}</span>
          </button>

          <div className="relative flex items-center">
            <div className="flex-1 border-t border-[#23252C]" />
            <span className="px-3 text-xs text-zinc-500">or use admin credentials</span>
            <div className="flex-1 border-t border-[#23252C]" />
          </div>

          {/* Toggle when first-run local admin claim is available */}
          {authStatusLoaded && canSetupLocal && (
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#121316] border border-[#23252C]">
              <button
                type="button"
                onClick={() => {
                  setMode('setup');
                  setError(null);
                }}
                className={`py-2 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  mode === 'setup'
                    ? 'bg-[#20222A] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Create Admin Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError(null);
                }}
                className={`py-2 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  mode === 'signin'
                    ? 'bg-[#20222A] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Existing Admin
              </button>
            </div>
          )}

          {/* Local Password Form */}
          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            {mode === 'setup' && (
              <div>
                <label htmlFor="admin-name" className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Admin Full Name
                </label>
                <div className="relative">
                  <User className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="admin-name"
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Aarav Sharma"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-lg bg-[#121316] border border-[#262830] text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="admin-email" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="admin-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@ironcore.fit"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-lg bg-[#121316] border border-[#262830] text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#B8FF2C]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-xs font-medium text-zinc-300 mb-1.5">
                {mode === 'setup' ? 'Create Password (min. 8 characters)' : 'Password'}
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="admin-password"
                  type="password"
                  required
                  minLength={mode === 'setup' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'setup' ? 'Choose a strong password' : 'Enter your password'}
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-lg bg-[#121316] border border-[#262830] text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#B8FF2C]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || googleSubmitting}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#18191E] hover:bg-[#22242C] text-white border border-[#2C2E38] text-sm font-medium disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF2C]"
            >
              <ShieldCheck className="h-4 w-4 text-[#B8FF2C]" />
              <span>
                {submitting
                  ? mode === 'setup'
                    ? 'Creating Admin Account...'
                    : 'Verifying Credentials...'
                  : mode === 'setup'
                    ? 'Set Up & Sign In as Admin'
                    : 'Sign In with Password'}
              </span>
            </button>
          </form>

          <p className="text-xs text-zinc-500 leading-relaxed">
            Passwords are hashed server-side with salted scrypt. Sessions use short-lived bearer tokens verified on every API request.
          </p>
        </div>
      </div>
    </div>
  );
}
