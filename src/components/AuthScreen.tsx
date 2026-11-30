import React, { useEffect, useState } from 'react';
import { ArrowRight, Eye, EyeOff, Loader2, Lock, User } from 'lucide-react';
import type { AppStatePayload, AuthUser } from '../types/nutrition';
import {
  fetchHealthStatus,
  loginAccount,
  registerAccount,
} from '../services/api';
import { BrandMark } from './BrandMark';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthScreenProps {
  onAuthenticated: (user: AuthUser, state: AppStatePayload) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dbWarning, setDbWarning] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchHealthStatus()
      .then((h) => {
        if (!active) return;
        if (h.storage === 'missing-supabase-env') {
          const missing: string[] = [];
          if (!h.hasUrl) missing.push('SUPABASE_URL');
          if (!h.hasKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');
          setDbWarning(
            `Database not connected on Vercel (missing ${missing.join(
              ' & '
            )}). Add them in Vercel Environment Variables and Redeploy so accounts persist.`
          );
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      setError('Please enter your username and password.');
      return;
    }

    setLoading(true);
    try {
      const result =
        mode === 'login'
          ? await loginAccount(trimmedUser, password, rememberMe)
          : await registerAccount(trimmedUser, password, rememberMe);
      onAuthenticated(result.user, result.state);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to sign in. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#101210] text-[#F4F6F3] flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <BrandMark size={44} />
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              Kiko AI
            </h1>
            <p className="text-xs font-medium text-[#B6F28B] mt-0.5">
              Nutrition Assistant
            </p>
            <p className="text-sm text-[#A0A89E] mt-1.5">
              Sign in or create an account so your profile, targets, meals, and
              session stay saved in the database.
            </p>
          </div>
        </div>

        <div className="bg-[#171A17] border border-white/[0.08] rounded-3xl p-5 sm:p-6 space-y-5">
          {/* Mode Switch */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#101210] border border-white/[0.06]">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`min-h-[42px] rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
                mode === 'login'
                  ? 'bg-[#B6F28B] text-[#101210]'
                  : 'text-[#A0A89E] hover:text-[#F4F6F3]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`min-h-[42px] rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
                mode === 'register'
                  ? 'bg-[#B6F28B] text-[#101210]'
                  : 'text-[#A0A89E] hover:text-[#F4F6F3]'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="auth-username"
                className="block text-xs font-medium text-[#A0A89E] mb-1.5"
              >
                Username
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#6E766C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-username"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="Enter your username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full min-h-[48px] bg-[#101210] border border-white/[0.1] rounded-2xl pl-10 pr-4 text-sm text-[#F4F6F3] placeholder:text-[#6E766C] focus:outline-none focus:border-[#B6F28B]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium text-[#A0A89E] mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#6E766C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={
                    mode === 'login' ? 'current-password' : 'new-password'
                  }
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[48px] bg-[#101210] border border-white/[0.1] rounded-2xl pl-10 pr-12 text-sm text-[#F4F6F3] placeholder:text-[#6E766C] focus:outline-none focus:border-[#B6F28B]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] rounded-xl text-[#A0A89E] hover:text-[#F4F6F3] flex items-center justify-center"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <label
              htmlFor="auth-remember"
              className="flex items-center gap-2.5 cursor-pointer select-none py-1"
            >
              <input
                id="auth-remember"
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 rounded border-white/20 bg-[#101210] accent-[#B6F28B]"
              />
              <span className="text-xs text-[#A0A89E]">
                Remember me on this browser &amp; phone (30 days)
              </span>
            </label>

            {dbWarning && (
              <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200">
                {dbWarning}
              </div>
            )}

            {error && (
              <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-400/30 text-xs text-red-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] rounded-2xl bg-[#B6F28B] text-[#101210] text-sm font-semibold hover:brightness-105 active:scale-[0.99] disabled:opacity-60 flex items-center justify-center gap-2 transition-all"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    {mode === 'login' ? 'Signing in...' : 'Creating account...'}
                  </span>
                </>
              ) : (
                <>
                  <span>
                    {mode === 'login' ? 'Sign In' : 'Create Account'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <p className="text-xs text-center text-[#6E766C]">
            {mode === 'login'
              ? 'New here? Switch to Create Account to save your account in the database.'
              : 'Creating an account saves your login and remembers your session.'}
          </p>
        </div>

        <PWAInstallButton variant="card" />
      </div>
    </div>
  );
};
