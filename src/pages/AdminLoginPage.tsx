import React, { useState } from 'react';
import { Eye, EyeOff, Mail, CheckCircle2, ShieldCheck, AlertCircle } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { t } from '../lib/i18n.ts';
import { apiFetch } from '../lib/api.ts';
import { supabase } from '../lib/supabaseClient.ts';
import type { UserProfile } from '../types.ts';
import { BrandLogo } from '../components/BrandLogo.tsx';

export const AdminLoginPage: React.FC = () => {
  const { lang, platformSettings, setAuthSession, navigate, notify } = useApp();
  const labels = t(lang);
  const brandName = lang === 'ar' ? platformSettings.platform_name_ar : platformSettings.platform_name_en;

  const [tab, setTab] = useState<'login' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [forgotEmail, setForgotEmail] = useState('');
  const [emailResetSent, setEmailResetSent] = useState(false);

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleAdminSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmedId = email.trim();
    if (!trimmedId || !password) {
      setError(
        lang === 'ar'
          ? 'يرجى إدخال اسم المستخدم أو البريد الإلكتروني وكلمة المرور.'
          : 'Please enter your username/email and password.'
      );
      return;
    }
    setLoading(true);
    try {
      const data = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/admin-login', {
        method: 'POST',
        body: JSON.stringify({ email: trimmedId, password }),
      });
      setAuthSession(data.user, data.token);
      notify(lang === 'ar' ? `تم دخول ${data.user.full_name}` : `Signed in as ${data.user.full_name}`, 'success');
      navigate('/admin');
    } catch (err: any) {
      setError(
        err?.message ||
          (lang === 'ar' ? 'تعذر تسجيل الدخول.' : 'Sign-in failed.')
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSendAdminResetEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setEmailResetSent(false);
    const trimmedEmail = forgotEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError(
        lang === 'ar' ? 'يرجى إدخال بريد إلكتروني صحيح.' : 'Please enter a valid email address.'
      );
      return;
    }
    setLoading(true);
    try {
      const checkRes = await apiFetch<{ is_staff: boolean }>(
        `/api/public/check-staff-email?email=${encodeURIComponent(trimmedEmail)}`
      );
      if (!checkRes?.is_staff) {
        setError(
          lang === 'ar'
            ? 'عذراً، هذا البريد غير مسجل كحساب مشرف في إعدادات المنصة.'
            : 'This email is not registered as a supervisor in platform settings.'
        );
        setLoading(false);
        return;
      }

      const { error: resetError } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo: window.location.origin + '/reset-password',
      });
      if (resetError) throw resetError;
      setEmailResetSent(true);
      notify(
        lang === 'ar'
          ? 'تم إرسال رابط استعادة كلمة مرور المشرف إلى بريدك الإلكتروني.'
          : 'Admin password reset link has been sent to your email.',
        'success'
      );
    } catch (err: any) {
      setError(
        err?.message ||
          (lang === 'ar'
            ? 'تعذر إرسال رابط الاستعادة. يرجى التحقق والمحاولة مجدداً.'
            : 'Failed to send password reset link.')
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto px-4 sm:px-6 py-12">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm">
        <div className="flex items-center justify-between gap-3 mb-6 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <BrandLogo size={32} />
            <div>
              <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">{brandName}</div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                {lang === 'ar' ? 'بوابة دخول المشرف العام' : 'Admin Sign In'}
              </h1>
            </div>
          </div>
          <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[11px] font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Supabase Auth</span>
          </div>
        </div>

        {error && (
          <div className="mb-5 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {tab === 'login' ? (
          <form onSubmit={handleAdminSignIn} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {lang === 'ar' ? 'اسم المستخدم أو البريد الإلكتروني' : 'Username or Email'}
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute start-3.5 top-3" />
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin / supervisor@example.com"
                  className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  {labels.password}
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setForgotEmail(email.includes('@') ? email : '');
                    setEmailResetSent(false);
                    setTab('forgot');
                  }}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {lang === 'ar' ? 'نسيت كلمة المرور؟' : 'Forgot password?'}
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={lang === 'ar' ? 'إظهار أو إخفاء كلمة المرور' : 'Toggle password visibility'}
                  className="absolute inset-y-0 end-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {loading ? '...' : labels.loginBtn}
            </button>
          </form>
        ) : (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {lang === 'ar' ? 'استعادة كلمة مرور المشرف' : 'Admin Password Recovery'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {lang === 'ar'
                    ? 'أدخل بريد المشرف المعتمد لإرسال رابط إعادة تعيين كلمة المرور.'
                    : 'Enter your authorized admin email to receive a password reset link.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setTab('login');
                }}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline shrink-0 cursor-pointer"
              >
                {lang === 'ar' ? 'العودة للدخول' : 'Back to Login'}
              </button>
            </div>

            {emailResetSent ? (
              <div className="p-5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-3 text-center">
                <div className="w-11 h-11 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                  {lang === 'ar' ? 'تم إرسال رابط الاستعادة!' : 'Reset Link Sent!'}
                </div>
                <p className="text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
                  {lang === 'ar'
                    ? `تم إرسال رابط إعادة تعيين كلمة المرور إلى (${forgotEmail}). افتح الرسالة واضغط على الرابط لتعيين كلمة مرور جديدة.`
                    : `We sent a password reset link to ${forgotEmail}. Open the email and click the link to set a new password.`}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEmailResetSent(false);
                      setError('');
                    }}
                    className="px-4 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 text-xs font-semibold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40 cursor-pointer"
                  >
                    {lang === 'ar' ? 'إعادة الإرسال' : 'Resend Link'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmailResetSent(false);
                      setError('');
                      setTab('login');
                    }}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    {lang === 'ar' ? 'العودة للدخول' : 'Back to Login'}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSendAdminResetEmail} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {lang === 'ar' ? 'بريد المشرف الإلكتروني' : 'Admin Email Address'}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute start-3.5 top-3" />
                    <input
                      type="email"
                      required
                      dir="ltr"
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder="admin@example.com"
                      className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {loading
                    ? '...'
                    : lang === 'ar'
                    ? 'إرسال رابط استعادة كلمة المرور'
                    : 'Send Password Reset Link'}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
