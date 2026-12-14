import React, { useEffect, useState } from 'react';
import {
  Upload,
  Copy,
  Check,
  Smartphone,
  Landmark,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  X,
  Clock,
  Tag,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { t } from '../lib/i18n.ts';
import { apiFetch } from '../lib/api.ts';
import type { Course, PaymentMethod } from '../types.ts';
import { BrandLogo } from '../components/BrandLogo.tsx';

interface CheckoutPageProps {
  courseId: number;
}

interface AppliedDiscount {
  code: string;
  discount_type: 'percent' | 'fixed';
  discount_value: number;
  original_amount: number;
  discount_amount: number;
  final_amount: number;
}

export const CheckoutPage: React.FC<CheckoutPageProps> = ({ courseId }) => {
  const { lang, user, platformSettings, navigate, notify } = useApp();
  const labels = t(lang);
  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;
  const brandName = lang === 'ar' ? platformSettings.platform_name_ar : platformSettings.platform_name_en;

  const [course, setCourse] = useState<Course | null>(null);
  const [method, setMethod] = useState<PaymentMethod>('vodafone_cash');
  const [senderAccount, setSenderAccount] = useState('');
  const [screenshotData, setScreenshotData] = useState('');
  const [copiedTarget, setCopiedTarget] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [unlockedFree, setUnlockedFree] = useState(false);

  // Discount code state
  const [promoInput, setPromoInput] = useState('');
  const [validatingPromo, setValidatingPromo] = useState(false);
  const [promoError, setPromoError] = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState<AppliedDiscount | null>(null);

  useEffect(() => {
    if (!user) {
      navigate('/login');
      return;
    }
    const load = async () => {
      try {
        const courseRes = await apiFetch<{ course: Course }>(`/api/courses/${courseId}`);
        setCourse(courseRes.course);
      } catch (err: any) {
        notify(err.message, 'error');
      }
    };
    load();
  }, [courseId, user?.id]);

  const handleApplyPromo = async () => {
    const clean = promoInput.trim().toUpperCase();
    if (!clean) {
      setPromoError(lang === 'ar' ? 'أدخل كود الخصم أولاً' : 'Please enter a discount code');
      return;
    }
    setValidatingPromo(true);
    setPromoError('');
    try {
      const res = await apiFetch<AppliedDiscount & { valid: boolean }>('/api/discount-codes/validate', {
        method: 'POST',
        body: JSON.stringify({ code: clean, course_id: courseId }),
      });
      setAppliedDiscount({
        code: res.code,
        discount_type: res.discount_type,
        discount_value: res.discount_value,
        original_amount: res.original_amount,
        discount_amount: res.discount_amount,
        final_amount: res.final_amount,
      });
      notify(
        lang === 'ar'
          ? `تم تطبيق كود الخصم ${res.code} (خصم ${res.discount_amount} ${labels.egp})`
          : `Discount code ${res.code} applied (-${res.discount_amount} ${labels.egp})`,
        'success'
      );
    } catch (err: any) {
      setAppliedDiscount(null);
      setPromoError(err.message);
    } finally {
      setValidatingPromo(false);
    }
  };

  const handleRemovePromo = () => {
    setAppliedDiscount(null);
    setPromoInput('');
    setPromoError('');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) {
      notify(lang === 'ar' ? 'يرجى رفع صورة PNG أو JPG أو WebP' : 'Please upload PNG, JPG, or WebP image', 'error');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      notify(lang === 'ar' ? 'الحد الأقصى لحجم الصورة 3 ميجابايت' : 'Max image size is 3MB', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setScreenshotData(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(true);
      setTimeout(() => setCopiedTarget(false), 1500);
    } catch {
      // ignore
    }
  };

  const baseAmount = course ? (course.effective_price ?? course.price) : 0;
  const finalAmount = appliedDiscount ? appliedDiscount.final_amount : baseAmount;
  const isFreeViaCode = Boolean(appliedDiscount && finalAmount === 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFreeViaCode && !screenshotData) {
      notify(
        lang === 'ar'
          ? 'يرجى رفع صورة إثبات الدفع (يمكنك إرسال الصورة فقط أو مع الرقم/الحساب)'
          : 'Please attach the payment proof screenshot (alone or with sender account)',
        'error'
      );
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ unlocked?: boolean }>('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          course_id: courseId,
          method,
          sender_account: senderAccount,
          screenshot_data: screenshotData,
          discount_code: appliedDiscount?.code || undefined,
        }),
      });
      if (res?.unlocked) {
        setUnlockedFree(true);
        notify(lang === 'ar' ? 'تم تفعيل الدورة مجاناً بكود الخصم!' : 'Course unlocked with discount code!', 'success');
      } else {
        setSubmitted(true);
        notify(lang === 'ar' ? 'تم إرسال طلب الدفع وإثبات التحويل للمراجعة!' : 'Payment proof submitted for review!', 'success');
      }
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (!course) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12">
        <div className="h-64 rounded-2xl bg-slate-100 dark:bg-slate-900 animate-pulse" />
      </div>
    );
  }

  const courseTitle = lang === 'ar' ? course.title_ar : course.title_en;
  const destinationValue =
    method === 'vodafone_cash' ? platformSettings.vodafone_cash_number : platformSettings.instapay_address;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
      <button
        type="button"
        onClick={() => navigate(`/course/${course.id}`)}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white mb-6 cursor-pointer"
      >
        <BackIcon className="w-3.5 h-3.5" />
        <span>{labels.backToCourses}</span>
      </button>

      {unlockedFree ? (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-white dark:bg-slate-900 p-8 text-center space-y-4">
          <CheckCircle2 className="w-12 h-12 mx-auto text-emerald-600 dark:text-emerald-400" />
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            {lang === 'ar' ? 'تم تفعيل الدورة بنجاح!' : 'Course Unlocked Successfully!'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            {lang === 'ar'
              ? 'تم استخدام كود الخصم وتفعيل اشتراكك في الدورة فوراً. يمكنك البدء في الدروس الآن.'
              : 'Your discount code covered 100% of the course fee. You can start learning right away.'}
          </p>
          <div className="pt-2 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate(`/course/${course.id}`)}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
            >
              {labels.startLearning}
            </button>
          </div>
        </div>
      ) : submitted || course.pending_payment ? (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-white dark:bg-slate-900 p-8 text-center space-y-4">
          {submitted ? (
            <CheckCircle2 className="w-12 h-12 mx-auto text-emerald-600 dark:text-emerald-400" />
          ) : (
            <Clock className="w-12 h-12 mx-auto text-amber-500" />
          )}
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            {submitted
              ? lang === 'ar'
                ? 'تم استلام إثبات الدفع بنجاح'
                : 'Payment Proof Received'
              : lang === 'ar'
                ? 'طلب الدفع قيد المراجعة حالياً'
                : 'Payment Request Under Review'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            {lang === 'ar'
              ? 'ستقوم الإدارة بمراجعة صورة الإيصال والبيانات المرسلة وتفعيل الدورة على حسابك فور التأكد من الدفع.'
              : 'Administration will verify your transfer proof and unlock the course once payment is confirmed.'}
          </p>
          <div className="pt-2 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/my-learning')}
              className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold cursor-pointer"
            >
              {labels.navMyLearning}
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <BrandLogo size={36} />
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {brandName} · {labels.checkoutTitle}
                </div>
                <h1 className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">{courseTitle}</h1>
              </div>
            </div>
            <div className="text-end tabular-nums">
              {appliedDiscount && (
                <div className="text-xs text-slate-400 line-through">
                  {appliedDiscount.original_amount} {labels.egp}
                </div>
              )}
              <div className="text-2xl font-extrabold text-blue-600 dark:text-blue-400">
                {finalAmount} {labels.egp}
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Discount / Promo Code Box */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                <Tag className="w-3.5 h-3.5 text-[#F97316]" />
                <span>{lang === 'ar' ? 'هل لديك كود خصم؟' : 'Have a Discount Code?'}</span>
              </label>

              {appliedDiscount ? (
                <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs">
                  <div className="space-y-0.5">
                    <div className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        {lang === 'ar' ? 'تم تطبيق الكود:' : 'Applied code:'}{' '}
                        <code className="font-mono" dir="ltr">
                          {appliedDiscount.code}
                        </code>
                      </span>
                    </div>
                    <div className="text-slate-600 dark:text-slate-300 tabular-nums">
                      {lang === 'ar'
                        ? `قيمة الخصم: ${appliedDiscount.discount_amount} ${labels.egp} — المطلوب دفعه: ${appliedDiscount.final_amount} ${labels.egp}`
                        : `Discount: ${appliedDiscount.discount_amount} ${labels.egp} — Final total: ${appliedDiscount.final_amount} ${labels.egp}`}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleRemovePromo}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {lang === 'ar' ? 'إزالة' : 'Remove'}
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={promoInput}
                      onChange={(e) => {
                        setPromoInput(e.target.value.toUpperCase());
                        if (promoError) setPromoError('');
                      }}
                      placeholder={lang === 'ar' ? 'أدخل كود الخصم مثل SAVE20' : 'Enter code e.g. SAVE20'}
                      className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-[#F97316]"
                    />
                    <button
                      type="button"
                      disabled={validatingPromo}
                      onClick={handleApplyPromo}
                      className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-60 cursor-pointer shrink-0"
                    >
                      {validatingPromo ? '...' : lang === 'ar' ? 'تطبيق' : 'Apply'}
                    </button>
                  </div>
                  {promoError && <p className="text-xs text-rose-600 dark:text-rose-400">{promoError}</p>}
                </div>
              )}
            </div>

            {isFreeViaCode ? (
              <div className="p-5 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/20 text-center space-y-3">
                <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                  {lang === 'ar'
                    ? 'كود الخصم يغطي 100% من سعر الدورة — لا يلزم تحويل مالي.'
                    : 'Your discount code covers 100% of the course fee — no transfer required.'}
                </p>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {submitting
                    ? '...'
                    : lang === 'ar'
                      ? 'تفعيل الدورة مجاناً بكود الخصم'
                      : 'Unlock Course Free with Discount Code'}
                </button>
              </div>
            ) : (
              <>
                {/* Payment Method Selector */}
                <div>
                  <label className="block text-sm font-semibold text-slate-900 dark:text-white mb-2.5">
                    {lang === 'ar' ? '1. اختر وسيلة الدفع' : '1. Select Payment Method'}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setMethod('vodafone_cash')}
                      className={`p-4 rounded-xl border text-start flex items-center gap-3 transition-colors cursor-pointer ${
                        method === 'vodafone_cash'
                          ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <Smartphone className="w-5 h-5 text-rose-600 shrink-0" />
                      <div>
                        <div className="text-sm font-bold text-slate-900 dark:text-white">{labels.vodafoneCash}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {lang === 'ar' ? 'تحويل محفظة إلكترونية' : 'Mobile Wallet Transfer'}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMethod('instapay')}
                      className={`p-4 rounded-xl border text-start flex items-center gap-3 transition-colors cursor-pointer ${
                        method === 'instapay'
                          ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <Landmark className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <div>
                        <div className="text-sm font-bold text-slate-900 dark:text-white">{labels.instapay}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {lang === 'ar' ? 'تحويل بنكي لحظي' : 'Instant Bank Transfer'}
                        </div>
                      </div>
                    </button>
                  </div>
                </div>

                {/* Transfer Destination Box */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {labels.transferTo}{' '}
                    <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                      ({finalAmount} {labels.egp})
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-base sm:text-lg font-mono font-bold text-slate-900 dark:text-white tabular-nums" dir="ltr">
                        {destinationValue}
                      </div>
                      {method === 'instapay' && (
                        <div className="text-xs text-slate-500">{platformSettings.instapay_name}</div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(destinationValue)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
                    >
                      {copiedTarget ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedTarget ? labels.copied : labels.copyCode}</span>
                    </button>
                  </div>
                </div>

                {/* Sender Account / Number */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {lang === 'ar'
                      ? '2. الرقم أو الحساب الذي قمت بالتحويل منه (اختياري — يُرسل مع الصورة)'
                      : '2. Phone Number or Account Transferred From (Optional with Screenshot)'}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={senderAccount}
                    onChange={(e) => setSenderAccount(e.target.value)}
                    placeholder={method === 'vodafone_cash' ? '010XXXXXXXX' : 'username@instapay / 010XXXXXXXX'}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Screenshot Receipt Upload */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {lang === 'ar'
                      ? '3. صورة إثبات الدفع / التحويل (إلزامي — يمكن الاكتفاء بالصورة فقط)'
                      : '3. Proof of Payment Screenshot (Required — image alone is accepted)'}
                  </label>
                  {!screenshotData ? (
                    <label className="flex flex-col items-center justify-center p-6 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 transition-colors cursor-pointer bg-slate-50/50 dark:bg-slate-950/50">
                      <Upload className="w-6 h-6 text-slate-400 mb-2" />
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {lang === 'ar'
                          ? 'اضغط لاختيار صورة الإيصال (PNG / JPG / WebP)'
                          : 'Click to upload receipt screenshot (PNG / JPG / WebP)'}
                      </span>
                      <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleFileChange} className="hidden" />
                    </label>
                  ) : (
                    <div className="relative rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50 dark:bg-slate-950">
                      <button
                        type="button"
                        onClick={() => setScreenshotData('')}
                        className="absolute top-2 end-2 p-1.5 rounded-lg bg-slate-900/80 text-white hover:bg-rose-600 cursor-pointer"
                        title={lang === 'ar' ? 'إزالة الصورة' : 'Remove image'}
                      >
                        <X className="w-4 h-4" />
                      </button>
                      <img src={screenshotData} alt="Receipt preview" className="max-h-60 mx-auto rounded-lg object-contain" />
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {submitting ? '...' : labels.submitPayment}
                </button>
              </>
            )}
          </form>
        </div>
      )}
    </div>
  );
};
