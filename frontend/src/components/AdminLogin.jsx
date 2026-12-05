import { useEffect, useRef, useState } from 'react';
import { Lock, Mail, Eye, EyeOff, AlertCircle, Loader2, X, Shield } from 'lucide-react';
import { api, ensureCsrfToken } from '../services/api';

export default function AdminLogin({
  isOpen = true,
  isModal = true,
  onClose,
  onSuccess,
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const emailInputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    ensureCsrfToken(true).catch(() => {});
    const timer = setTimeout(() => {
      emailInputRef.current?.focus();
    }, 40);

    function handleKeyDown(e) {
      if (isModal && e.key === 'Escape' && onClose) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isModal, onClose]);

  if (!isOpen) return null;

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (!email.trim() || !password) {
      setError('Please enter both Email and Password.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await api.adminLogin({
        email: email.trim(),
        password,
      });
      setPassword('');
      if (onSuccess) {
        onSuccess(data.admin);
      }
    } catch (err) {
      setError(err.message || 'Invalid email or password.');
    } finally {
      setSubmitting(false);
    }
  }

  const cardContent = (
    <div className="cyber-card relative w-full max-w-md rounded-2xl p-6 sm:p-8">
      {isModal && onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close admin login"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-[#94a3b8] transition hover:bg-[#10b981]/10 hover:text-[#f0fdf4]"
        >
          <X className="h-4 w-4" />
        </button>
      )}

      <div className="mb-6 flex flex-col items-center text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-[#10b981]/35 bg-[#10b981]/15 text-[#10b981] shadow-[0_0_24px_rgba(16,185,129,0.25)]">
          <Shield className="h-6 w-6" />
        </div>
        <h2 className="font-display text-xl font-bold tracking-wider text-[#f0fdf4]">
          ADMIN ACCESS
        </h2>
        <p className="mt-1 text-xs text-[#94a3b8]">
          Authorized personnel authentication required
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="admin-email"
            className="mb-1.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#94a3b8]"
          >
            <Mail className="h-3.5 w-3.5 text-[#10b981]" />
            Email
          </label>
          <input
            ref={emailInputRef}
            id="admin-email"
            type="email"
            required
            autoComplete="username"
            placeholder="host1@nxgen.edu"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="min-h-[46px] w-full rounded-xl border border-[#10b981]/25 bg-[#111820] px-4 py-3 text-base text-[#f0fdf4] placeholder-[#94a3b8]/50 outline-none transition focus:border-[#10b981] focus:ring-2 focus:ring-[#10b981]/20 sm:text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="admin-password"
            className="mb-1.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#94a3b8]"
          >
            <Lock className="h-3.5 w-3.5 text-[#10b981]" />
            Password
          </label>
          <div className="relative">
            <input
              id="admin-password"
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="current-password"
              placeholder="Enter admin password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="min-h-[46px] w-full rounded-xl border border-[#10b981]/25 bg-[#111820] py-3 pl-4 pr-11 text-base text-[#f0fdf4] placeholder-[#94a3b8]/50 outline-none transition focus:border-[#10b981] focus:ring-2 focus:ring-[#10b981]/20 sm:text-sm"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#94a3b8] transition hover:text-[#10b981]"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="emerald-glow-btn mt-2 flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-extrabold tracking-wider disabled:opacity-60"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              VERIFYING...
            </>
          ) : (
            'LOGIN'
          )}
        </button>
      </form>
    </div>
  );

  if (!isModal) {
    return cardContent;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Admin Access Login"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0d1117]/80 p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) {
          onClose();
        }
      }}
    >
      {cardContent}
    </div>
  );
}
