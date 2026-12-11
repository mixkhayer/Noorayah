import React, { useEffect, useRef, useState } from 'react';
import { X, Mail, Phone, Link2, CheckCircle2, AlertCircle, ShieldCheck } from 'lucide-react';
import type { ConfirmationResult, RecaptchaVerifier } from 'firebase/auth';
import { useApp } from '../contexts/AppContext';
import {
  createPhoneRecaptcha,
  linkEmailToCurrentAccount,
  linkGoogleToCurrentAccount,
  linkPhoneOtp,
  sendPasswordlessEmailLink,
  sendPhoneOtp,
  signInWithGoogle,
} from '../services/firebase';
import {
  getOtpResendRemainingSec,
  isOtpLocked,
  OTP_EXPIRY_MS,
  recordOtpFailedAttempt,
  type OtpGuardState,
} from '../utils/quranHelpers';

type AuthTab = 'google' | 'email' | 'phone';

export const AuthModal: React.FC = () => {
  const { authModalOpen, setAuthModalOpen, user, pushToast } = useApp();
  const [tab, setTab] = useState<AuthTab>('google');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Email state
  const [email, setEmail] = useState('');
  const [linkPassword, setLinkPassword] = useState('');
  const [emailSent, setEmailSent] = useState(false);

  // Phone OTP state
  const [phoneInput, setPhoneInput] = useState('+880');
  const [otpCode, setOtpCode] = useState('');
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const [otpSentAtMs, setOtpSentAtMs] = useState<number | null>(null);
  const [otpGuard, setOtpGuard] = useState<OtpGuardState>({
    attempts: 0,
    lastSentAtMs: 0,
    lockedUntilMs: 0,
  });
  const [cooldownSec, setCooldownSec] = useState(0);
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  // Escape handler
  useEffect(() => {
    if (!authModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAuthModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [authModalOpen, setAuthModalOpen]);

  // Cooldown ticker for OTP resend
  useEffect(() => {
    if (!authModalOpen) return;
    const id = window.setInterval(() => {
      setCooldownSec(getOtpResendRemainingSec(otpGuard));
    }, 1000);
    return () => window.clearInterval(id);
  }, [authModalOpen, otpGuard]);

  // Cleanup recaptcha when modal closes or switches away from phone
  useEffect(() => {
    if (!authModalOpen || tab !== 'phone') {
      if (recaptchaRef.current) {
        try {
          recaptchaRef.current.clear();
        } catch {
          // Ignore clear errors
        }
        recaptchaRef.current = null;
      }
    }
  }, [authModalOpen, tab]);

  if (!authModalOpen) return null;

  const isLinkingMode = Boolean(user);

  const handleGoogleAction = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      if (isLinkingMode) {
        await linkGoogleToCurrentAccount();
        pushToast('Google account linked successfully.', 'success');
      } else {
        await signInWithGoogle();
        pushToast('Signed in with Google.', 'success');
      }
      setAuthModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendEmailLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    setLoading(true);
    try {
      if (isLinkingMode) {
        if (linkPassword.length < 8) {
          setErrorMsg('Please enter a password of at least 8 characters to link this email.');
          setLoading(false);
          return;
        }
        await linkEmailToCurrentAccount(trimmed, linkPassword);
        pushToast('Email method linked to your account.', 'success');
        setAuthModalOpen(false);
      } else {
        await sendPasswordlessEmailLink(trimmed);
        setEmailSent(true);
        pushToast('Verification sign-in link sent to your email.', 'success');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send email link.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (isOtpLocked(otpGuard)) {
      setErrorMsg('Too many verification attempts. Please wait a few minutes before retrying.');
      return;
    }
    if (getOtpResendRemainingSec(otpGuard) > 0) {
      setErrorMsg(`Please wait ${getOtpResendRemainingSec(otpGuard)}s before requesting another code.`);
      return;
    }
    const cleanPhone = phoneInput.trim();
    if (!/^\+[1-9]\d{6,14}$/.test(cleanPhone)) {
      setErrorMsg('Enter a valid phone number in international format (e.g. +8801XXXXXXXXX).');
      return;
    }

    setLoading(true);
    try {
      if (!recaptchaRef.current) {
        recaptchaRef.current = createPhoneRecaptcha('noorayah-recaptcha-container');
      }
      const conf = isLinkingMode
        ? await linkPhoneOtp(cleanPhone, recaptchaRef.current)
        : await sendPhoneOtp(cleanPhone, recaptchaRef.current);

      const now = Date.now();
      setConfirmationResult(conf);
      setOtpSentAtMs(now);
      setOtpGuard((prev) => ({ ...prev, lastSentAtMs: now }));
      setCooldownSec(60);
      pushToast('SMS verification code sent.', 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send SMS code.');
      if (recaptchaRef.current) {
        try {
          recaptchaRef.current.clear();
        } catch {
          // Ignore
        }
        recaptchaRef.current = null;
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!confirmationResult) return;

    if (isOtpLocked(otpGuard)) {
      setErrorMsg('Verification temporarily locked due to failed attempts.');
      return;
    }
    if (otpSentAtMs && Date.now() - otpSentAtMs > OTP_EXPIRY_MS) {
      setErrorMsg('This verification code has expired. Please request a new code.');
      setConfirmationResult(null);
      return;
    }
    if (otpCode.trim().length < 6) {
      setErrorMsg('Enter the 6-digit SMS code.');
      return;
    }

    setLoading(true);
    try {
      await confirmationResult.confirm(otpCode.trim());
      pushToast(isLinkingMode ? 'Phone number linked.' : 'Signed in with phone number.', 'success');
      setAuthModalOpen(false);
    } catch (err) {
      const nextGuard = recordOtpFailedAttempt(otpGuard);
      setOtpGuard(nextGuard);
      setErrorMsg(
        isOtpLocked(nextGuard)
          ? 'Too many incorrect codes. Please wait 5 minutes before trying again.'
          : err instanceof Error
          ? err.message
          : 'Invalid verification code.'
      );
    } finally {
      setLoading(false);
    }
  };

  const linkedProviders = user?.providerData.map((p) => p.providerId) || [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="auth-modal-title" className="text-lg font-bold text-[var(--text-primary)]">
              {isLinkingMode ? 'Link Another Sign-In Method' : 'Sign in to Noorayah'}
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {isLinkingMode
                ? 'Keep your account identity connected across sign-in methods.'
                : 'Your reading progress, bookmarks, and notes stay on your device or Google Drive by default. Sign in for Qirat Reels or optional cloud sync in Settings.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAuthModalOpen(false)}
            aria-label="Close sign-in dialog"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Linked methods summary */}
        {isLinkingMode && linkedProviders.length > 0 && (
          <div className="mt-3 rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
            <span className="font-medium text-[var(--text-primary)]">Connected: </span>
            {linkedProviders
              .map((p) =>
                p === 'google.com' ? 'Google' : p === 'phone' ? 'Phone' : p === 'password' ? 'Email' : p
              )
              .join(' · ')}
          </div>
        )}

        {/* Method selector tabs */}
        <div className="mt-5 grid grid-cols-3 gap-1.5 rounded-xl bg-[var(--bg-subtle)] p-1">
          <button
            type="button"
            onClick={() => {
              setTab('google');
              setErrorMsg(null);
            }}
            className={`min-h-[40px] rounded-lg px-2 text-xs font-medium transition-colors ${
              tab === 'google'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Google
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('email');
              setErrorMsg(null);
            }}
            className={`flex min-h-[40px] items-center justify-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors ${
              tab === 'email'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Email</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('phone');
              setErrorMsg(null);
            }}
            className={`flex min-h-[40px] items-center justify-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors ${
              tab === 'phone'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Phone className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Phone</span>
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Google Tab */}
        {tab === 'google' && (
          <div className="mt-5 space-y-4">
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleGoogleAction()}
              className="gsi-material-button w-full disabled:opacity-60"
            >
              <span className="gsi-material-button-content-wrapper">
                <svg className="gsi-material-button-icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>
                  {loading
                    ? 'Connecting...'
                    : isLinkingMode
                    ? 'Link Google Account'
                    : 'Sign in with Google'}
                </span>
              </span>
            </button>
            <p className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Also enables optional Google Workspace backup if you grant permissions in Settings.
              </span>
            </p>
          </div>
        )}

        {/* Email Tab */}
        {tab === 'email' && (
          <div className="mt-5">
            {emailSent ? (
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 text-center space-y-2">
                <CheckCircle2 className="mx-auto h-7 w-7 text-[var(--accent-text)]" />
                <p className="text-sm font-semibold text-[var(--text-primary)]">Check your inbox</p>
                <p className="text-xs text-[var(--text-secondary)]">
                  We sent a verified sign-in link to <span className="font-medium">{email}</span>. Open
                  the link in this browser to complete sign-in.
                </p>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSendEmailLink(e)} className="space-y-3">
                <div>
                  <label htmlFor="auth-email" className="block text-xs font-medium text-[var(--text-secondary)]">
                    Email address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent-primary)]"
                  />
                </div>
                {isLinkingMode && (
                  <div>
                    <label
                      htmlFor="auth-link-pass"
                      className="block text-xs font-medium text-[var(--text-secondary)]"
                    >
                      Password for linked email (min 8 characters)
                    </label>
                    <input
                      id="auth-link-pass"
                      type="password"
                      required
                      minLength={8}
                      value={linkPassword}
                      onChange={(e) => setLinkPassword(e.target.value)}
                      placeholder="Create a strong password"
                      className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent-primary)]"
                    />
                  </div>
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
                >
                  {isLinkingMode ? <Link2 className="h-4 w-4" /> : <Mail className="h-4 w-4" />}
                  <span>
                    {loading
                      ? 'Sending...'
                      : isLinkingMode
                      ? 'Link Email Method'
                      : 'Send Passwordless Sign-In Link'}
                  </span>
                </button>
              </form>
            )}
          </div>
        )}

        {/* Phone OTP Tab */}
        {tab === 'phone' && (
          <div className="mt-5 space-y-4">
            {!confirmationResult ? (
              <form onSubmit={(e) => void handleSendPhoneOtp(e)} className="space-y-3">
                <div>
                  <label htmlFor="auth-phone" className="block text-xs font-medium text-[var(--text-secondary)]">
                    Phone number (international format)
                  </label>
                  <input
                    id="auth-phone"
                    type="tel"
                    required
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="+8801711000000"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent-primary)]"
                  />
                </div>
                <div id="noorayah-recaptcha-container" className="min-h-[78px]" />
                <button
                  type="submit"
                  disabled={loading || cooldownSec > 0}
                  className="min-h-[44px] w-full rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
                >
                  {loading
                    ? 'Sending SMS...'
                    : cooldownSec > 0
                    ? `Resend in ${cooldownSec}s`
                    : isLinkingMode
                    ? 'Send Verification Code to Link Phone'
                    : 'Send SMS Verification Code'}
                </button>
              </form>
            ) : (
              <form onSubmit={(e) => void handleVerifyOtp(e)} className="space-y-3">
                <div>
                  <label htmlFor="auth-otp" className="block text-xs font-medium text-[var(--text-secondary)]">
                    6-digit verification code (expires in 5 minutes)
                  </label>
                  <input
                    id="auth-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-center text-base tracking-widest text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent-primary)]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="min-h-[44px] w-full rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
                >
                  {loading ? 'Verifying...' : 'Verify & Continue'}
                </button>
                <button
                  type="button"
                  disabled={cooldownSec > 0}
                  onClick={() => setConfirmationResult(null)}
                  className="min-h-[44px] w-full rounded-xl px-3 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50"
                >
                  {cooldownSec > 0 ? `Request new code in ${cooldownSec}s` : 'Change number or resend'}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
