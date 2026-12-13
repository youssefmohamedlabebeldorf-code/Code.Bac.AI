import React, { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, AlertCircle, ArrowLeft, ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { apiFetch } from '../lib/api.ts';
import { supabase } from '../lib/supabaseClient.ts';
import { syncResetPasswordToPublicUsers } from '../lib/supabaseApi.ts';
import { BrandLogo } from '../components/BrandLogo.tsx';

export const ResetPasswordPage: React.FC = () => {
  const { lang, platformSettings, navigate, notify } = useApp();
  const brandName = lang === 'ar' ? platformSettings.platform_name_ar : platformSettings.platform_name_en;

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [sessionEmail, setSessionEmail] = useState('');
  const [hasRecoverySession, setHasRecoverySession] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const goToLogin = async (emailOverride?: string) => {
    const targetEmail = emailOverride || sessionEmail;
    let isStaff = false;
    if (targetEmail) {
      try {
        const res = await apiFetch<{ is_staff: boolean }>(
          `/api/public/check-staff-email?email=${encodeURIComponent(targetEmail)}`
        );
        isStaff = Boolean(res?.is_staff);
      } catch {
        isStaff = false;
      }
    }
    const targetPath = isStaff ? '/admin-login' : '/login';
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.replaceState(null, '', `/#${targetPath}`);
    }
    navigate(targetPath);
  };

  useEffect(() => {
    let active = true;

    const inspectRecoveryState = async () => {
      try {
        const hashRaw = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash;
        const hashParams = new URLSearchParams(hashRaw.includes('=') ? hashRaw : '');
        const searchParams = new URLSearchParams(window.location.search);

        const urlErrDesc = hashParams.get('error_description') || searchParams.get('error_description');
        if (urlErrDesc) {
          if (active) {
            setError(decodeURIComponent(urlErrDesc.replace(/\+/g, ' ')));
            setCheckingSession(false);
          }
          return;
        }

        const tokenHash = searchParams.get('token_hash');
        const linkType = searchParams.get('type');
        if (tokenHash && linkType === 'recovery') {
          await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' }).catch(() => {});
        }

        const { data } = await supabase.auth.getSession();
        if (active && data?.session) {
          setHasRecoverySession(true);
          setSessionEmail(data.session.user?.email || '');
        }
      } catch {
        // ignore transient session detection errors
      } finally {
        if (active) setCheckingSession(false);
      }
    };

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN' || session) {
        setHasRecoverySession(Boolean(session));
        setSessionEmail(session?.user?.email || '');
        setCheckingSession(false);
      }
    });

    inspectRecoveryState();

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (newPassword.length < 6) {
      setError(
        lang === 'ar'
          ? 'كلمة المرور يجب أن لا تقل عن 6 أحرف أو أرقام.'
          : 'Password must be at least 6 characters long.'
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      setError(
        lang === 'ar'
          ? 'كلمتا المرور غير متطابقتين. يرجى التأكد وإعادة المحاولة.'
          : 'Passwords do not match. Please double-check and try again.'
      );
      return;
    }

    setLoading(true);
    try {
      const { data, error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateError) {
        throw updateError;
      }

      const targetEmail = data?.user?.email || sessionEmail;
      if (targetEmail) {
        await syncResetPasswordToPublicUsers(targetEmail, newPassword);
      }

      await supabase.auth.signOut().catch(() => {});

      setSuccess(true);
      notify(
        lang === 'ar'
          ? 'تم تحديث كلمة المرور بنجاح! جارٍ تحويلك لصفحة تسجيل الدخول...'
          : 'Password updated successfully! Redirecting to sign in...',
        'success'
      );

      setTimeout(() => {
        goToLogin(targetEmail);
      }, 1800);
    } catch (err: any) {
      setError(
        err?.message ||
          (lang === 'ar'
            ? 'تعذر تحديث كلمة المرور. قد يكون رابط الاستعادة منتهي الصلاحية، يرجى طلب رابط جديد.'
            : 'Failed to update password. The reset link may have expired; please request a new one.')
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto px-4 sm:px-6 py-12">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm">
        <div className="flex items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-2.5">
            <BrandLogo size={30} />
            <span className="text-base font-bold text-slate-900 dark:text-white">{brandName}</span>
          </div>
          <button
            type="button"
            onClick={() => goToLogin()}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
          >
            {lang === 'ar' ? (
              <>
                <span>العودة للدخول</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </>
            ) : (
              <>
                <ArrowRight className="w-3.5 h-3.5 rotate-180" />
                <span>Back to Login</span>
              </>
            )}
          </button>
        </div>

        <div className="mb-6 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 mb-1.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              {lang === 'ar' ? 'تعيين كلمة مرور جديدة' : 'Set a New Password'}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {lang === 'ar'
              ? 'أدخل كلمة المرور الجديدة لحسابك وقم بتأكيدها لحفظ التغيير.'
              : 'Enter and confirm your new password to complete account recovery.'}
          </p>
        </div>

        {error && (
          <div className="mb-5 p-4 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {success ? (
          <div className="p-6 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-emerald-900 dark:text-emerald-200">
              {lang === 'ar' ? 'تم تحديث كلمة المرور بنجاح!' : 'Password Updated Successfully!'}
            </h2>
            <p className="text-xs sm:text-sm text-emerald-800 dark:text-emerald-300">
              {lang === 'ar'
                ? 'تم حفظ كلمة المرور الجديدة في قاعدة البيانات. سيتم توجيهك إلى صفحة تسجيل الدخول الآن.'
                : 'Your new password has been saved. Redirecting you to the sign-in page now.'}
            </p>
            <button
              type="button"
              onClick={() => goToLogin()}
              className="mt-2 inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              {lang === 'ar' ? 'الذهاب لتسجيل الدخول' : 'Go to Sign In'}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {!checkingSession && !hasRecoverySession && !error && (
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
                {lang === 'ar'
                  ? 'افتح هذه الصفحة عبر رابط الاستعادة المرسل إلى بريدك الإلكتروني لتتمكن من حفظ كلمة المرور الجديدة.'
                  : 'Open this page from the recovery link sent to your email to verify your session and save a new password.'}
              </div>
            )}

            {sessionEmail && (
              <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs text-blue-800 dark:text-blue-200">
                {lang === 'ar' ? `الحساب: ${sessionEmail}` : `Account: ${sessionEmail}`}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {lang === 'ar' ? 'كلمة المرور الجديدة' : 'New Password'}
              </label>
              <div className="relative">
                <input
                  type={showNew ? 'text' : 'password'}
                  required
                  minLength={6}
                  dir="ltr"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  aria-label={lang === 'ar' ? 'إظهار أو إخفاء كلمة المرور' : 'Toggle password visibility'}
                  className="absolute inset-y-0 end-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {lang === 'ar' ? 'تأكيد كلمة المرور الجديدة' : 'Confirm New Password'}
              </label>
              <div className="relative">
                <input
                  type={showConfirm ? 'text' : 'password'}
                  required
                  minLength={6}
                  dir="ltr"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((v) => !v)}
                  aria-label={lang === 'ar' ? 'إظهار أو إخفاء تأكيد كلمة المرور' : 'Toggle confirm password visibility'}
                  className="absolute inset-y-0 end-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || checkingSession}
              className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {loading
                ? '...'
                : lang === 'ar'
                ? 'حفظ كلمة المرور الجديدة'
                : 'Save New Password'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
