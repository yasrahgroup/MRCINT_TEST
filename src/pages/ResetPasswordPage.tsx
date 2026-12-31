import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import type { SafeAdminUser } from '../../shared/types.ts';
import { BrandMark } from '../components/BrandMark.tsx';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from '../lib/authContext.tsx';

const MIN_PASSWORD_LENGTH = 10;

export const ResetPasswordPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { setSession } = useAuth();

  const token = searchParams.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const passwordsMismatch = confirmPassword.length > 0 && password !== confirmPassword;
  const passwordTooShort = password.length > 0 && password.length < MIN_PASSWORD_LENGTH;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!token) {
      setError('This password reset link is missing its token. Request a new link from the sign-in page.');
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        token: string;
        user: SafeAdminUser;
        expiresAt?: string;
      }>('/api/auth/reset-password', {
        method: 'POST',
        body: { token, password },
      });
      setSession({ token: res.token, user: res.user, expiresAt: res.expiresAt });
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password. The link may have expired — request a new one.');
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[var(--color-bg)] blueprint-subtle flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-[460px] bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[12px] p-8 sm:p-10 space-y-6 shadow-[0_20px_50px_-28px_rgb(var(--color-ink-rgb)/0.22)]">
        <div className="text-center space-y-3">
          <Link to="/" className="inline-block">
            <BrandMark />
          </Link>
          <div className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-[var(--color-gold-tint)] text-[var(--color-gold)]">
            <KeyRound className="w-5 h-5" />
          </div>
          <h1 className="font-display text-3xl text-[var(--color-ink)] font-medium">Set a New Password</h1>
          <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
            Choose a new password for your CMS administrator account. You will be signed in automatically once it is updated.
          </p>
        </div>

        {!token && (
          <div role="alert" className="p-3.5 rounded-lg bg-[var(--color-red-tint)] border border-[var(--color-red)] text-sm text-[var(--color-red-ink)]">
            This reset link is missing its token. Request a new link from the{' '}
            <Link to="/admin" className="font-semibold underline">sign-in page</Link>.
          </div>
        )}

        {error && (
          <div role="alert" className="p-3.5 rounded-lg bg-[var(--color-red-tint)] border border-[var(--color-red)] text-sm text-[var(--color-red-ink)]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="reset-new-password" className="block text-xs font-semibold text-[var(--color-ink)] mb-1.5">
              New Password
            </label>
            <div className="relative">
              <input
                id="reset-new-password"
                required
                type={showPassword ? 'text' : 'password'}
                minLength={MIN_PASSWORD_LENGTH}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mrc-input pr-10"
                placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--color-text-secondary)] hover:text-[var(--color-ink)] rounded focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {passwordTooShort && (
              <p className="mt-1.5 text-xs text-[var(--color-red-ink)]">
                Password must be at least {MIN_PASSWORD_LENGTH} characters.
              </p>
            )}
          </div>

          <div>
            <label htmlFor="reset-confirm-password" className="block text-xs font-semibold text-[var(--color-ink)] mb-1.5">
              Confirm New Password
            </label>
            <input
              id="reset-confirm-password"
              required
              type={showPassword ? 'text' : 'password'}
              minLength={MIN_PASSWORD_LENGTH}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="mrc-input"
              placeholder="Repeat new password"
            />
            {passwordsMismatch && (
              <p className="mt-1.5 text-xs text-[var(--color-red-ink)]">Passwords do not match.</p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting || !token || passwordTooShort || passwordsMismatch}
            className="btn-primary w-full"
          >
            {submitting ? 'Updating Password…' : 'Update Password & Sign In'}
          </button>
        </form>

        <div className="pt-1 flex items-center justify-center gap-2 text-xs text-[var(--color-text-secondary)]">
          <ShieldCheck className="w-3.5 h-3.5 text-[var(--color-success-text)]" />
          <span>This link is single-use and expires after a short period.</span>
        </div>

        <div className="pt-2 flex justify-center">
          <Link
            to="/admin"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-ink)] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Sign In
          </Link>
        </div>
      </div>
    </main>
  );
};
