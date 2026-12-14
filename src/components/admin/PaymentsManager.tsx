import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Eye,
  Banknote,
  CalendarDays,
  CalendarRange,
  Trash2,
  Tag,
  Plus,
  Shuffle,
  Copy,
  Check,
  Power,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { t } from '../../lib/i18n.ts';
import { apiFetch } from '../../lib/api.ts';
import type { DiscountCode, DiscountType, IncomeSummary, PaymentRequest, PaymentStatus } from '../../types.ts';

interface DiscountCourseOption {
  id: number;
  title_ar: string;
  title_en: string;
  effective_price: number;
}

function generateRandomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `CPA-${suffix}`;
}

export const PaymentsManager: React.FC = () => {
  const { lang, notify } = useApp();
  const labels = t(lang);

  const [payments, setPayments] = useState<PaymentRequest[]>([]);
  const [income, setIncome] = useState<IncomeSummary>({
    dailyIncome: 0,
    dailyCount: 0,
    monthlyIncome: 0,
    monthlyCount: 0,
    totalIncome: 0,
    totalCount: 0,
    dailyBreakdown: [],
    monthlyBreakdown: [],
  });
  const [filter, setFilter] = useState<'all' | PaymentStatus>('all');
  const [inspectItem, setInspectItem] = useState<PaymentRequest | null>(null);
  const [adminNote, setAdminNote] = useState('');
  const [confirmClearIncome, setConfirmClearIncome] = useState(false);
  const [clearingIncome, setClearingIncome] = useState(false);

  // Discount / Promo Codes state
  const [discountCodes, setDiscountCodes] = useState<DiscountCode[]>([]);
  const [paidCourses, setPaidCourses] = useState<DiscountCourseOption[]>([]);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newType, setNewType] = useState<DiscountType>('percent');
  const [newValue, setNewValue] = useState('20');
  const [newCourseId, setNewCourseId] = useState('');
  const [newMaxUses, setNewMaxUses] = useState('');
  const [newExpiresAt, setNewExpiresAt] = useState('');
  const [creatingCode, setCreatingCode] = useState(false);
  const [copiedCodeId, setCopiedCodeId] = useState<number | null>(null);

  const loadPayments = async () => {
    try {
      const data = await apiFetch<{ payments: PaymentRequest[]; incomeSummary?: IncomeSummary }>('/api/admin/payments');
      setPayments(Array.isArray(data?.payments) ? data.payments : []);
      if (data?.incomeSummary) {
        setIncome({
          ...data.incomeSummary,
          dailyBreakdown: Array.isArray(data.incomeSummary.dailyBreakdown) ? data.incomeSummary.dailyBreakdown : [],
          monthlyBreakdown: Array.isArray(data.incomeSummary.monthlyBreakdown) ? data.incomeSummary.monthlyBreakdown : [],
        });
      }
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const loadDiscountCodes = async () => {
    try {
      const data = await apiFetch<{ discount_codes: DiscountCode[]; courses: DiscountCourseOption[] }>(
        '/api/admin/discount-codes'
      );
      setDiscountCodes(Array.isArray(data?.discount_codes) ? data.discount_codes : []);
      setPaidCourses(Array.isArray(data?.courses) ? data.courses : []);
    } catch {
      // ignore if initial load fails
    }
  };

  useEffect(() => {
    loadPayments();
    loadDiscountCodes();
  }, []);

  const handleReview = async (id: number, status: 'approved' | 'rejected', note?: string) => {
    try {
      await apiFetch(`/api/admin/payments/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ status, admin_note: note || '' }),
      });
      notify(
        status === 'approved'
          ? lang === 'ar'
            ? 'تم تأكيد الدفع وتفعيل الدورة للطالب'
            : 'Payment approved and course unlocked'
          : lang === 'ar'
            ? 'تم رفض طلب الدفع'
            : 'Payment rejected',
        'success'
      );
      setInspectItem(null);
      setAdminNote('');
      loadPayments();
      loadDiscountCodes();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleClearIncomeLog = async () => {
    setClearingIncome(true);
    try {
      const res = await apiFetch<{ ok: boolean; deleted_count: number; incomeSummary?: IncomeSummary }>(
        '/api/admin/payments/income-log',
        { method: 'DELETE' }
      );
      if (res.incomeSummary) setIncome(res.incomeSummary);
      setConfirmClearIncome(false);
      await loadPayments();
      notify(
        lang === 'ar'
          ? 'تم حذف سجل الدخل وتصفير الإحصائيات المالية مع الإبقاء على اشتراكات الطلاب المفعلة'
          : 'Income log cleared while keeping active student enrollments intact',
        'success'
      );
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setClearingIncome(false);
    }
  };

  const handleCreateDiscountCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newCode.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,32}$/.test(cleaned)) {
      notify(
        lang === 'ar'
          ? 'كود الخصم يجب أن يتكون من 3 إلى 32 حرفاً أو رقماً إنجليزياً فقط'
          : 'Discount code must be 3-32 English letters, numbers, hyphens, or underscores',
        'error'
      );
      return;
    }
    const valNum = Number(newValue);
    if (!Number.isFinite(valNum) || valNum <= 0 || (newType === 'percent' && valNum > 100)) {
      notify(
        lang === 'ar'
          ? newType === 'percent'
            ? 'نسبة الخصم يجب أن تكون بين 1 و 100%'
            : 'قيمة الخصم يجب أن تكون أكبر من صفر'
          : 'Please enter a valid discount value',
        'error'
      );
      return;
    }

    setCreatingCode(true);
    try {
      await apiFetch('/api/admin/discount-codes', {
        method: 'POST',
        body: JSON.stringify({
          code: cleaned,
          discount_type: newType,
          discount_value: valNum,
          course_id: newCourseId ? Number(newCourseId) : null,
          max_uses: newMaxUses ? Number(newMaxUses) : null,
          expires_at: newExpiresAt || null,
        }),
      });
      notify(lang === 'ar' ? `تم إنشاء كود الخصم ${cleaned} بنجاح` : `Discount code ${cleaned} created`, 'success');
      setNewCode('');
      setNewValue('20');
      setNewCourseId('');
      setNewMaxUses('');
      setNewExpiresAt('');
      setShowCreateForm(false);
      await loadDiscountCodes();
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setCreatingCode(false);
    }
  };

  const handleToggleCode = async (id: number) => {
    try {
      await apiFetch(`/api/admin/discount-codes/${id}/toggle`, { method: 'PATCH' });
      await loadDiscountCodes();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleDeleteCode = async (id: number) => {
    try {
      await apiFetch(`/api/admin/discount-codes/${id}`, { method: 'DELETE' });
      notify(lang === 'ar' ? 'تم حذف كود الخصم' : 'Discount code deleted', 'info');
      await loadDiscountCodes();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleCopyCode = async (id: number, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCodeId(id);
      setTimeout(() => setCopiedCodeId(null), 1500);
    } catch {
      // ignore
    }
  };

  const pendingCount = (payments || []).filter((p) => p.status === 'pending').length;
  const filtered = filter === 'all' ? (payments || []) : (payments || []).filter((p) => p.status === filter);

  return (
    <div className="space-y-6">
      {/* Daily & Monthly Income Summary */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Banknote className="w-5 h-5 text-emerald-600" />
              <span>{lang === 'ar' ? 'ملخص الدخل اليومي والشهري' : 'Daily & Monthly Income'}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'ar'
                ? 'يحسب من عمليات الدفع المقبولة فقط، ويمكنك حذف سجل الدخل في أي وقت دون إلغاء اشتراكات الطلاب.'
                : 'Calculated from approved payments. Clearing the income log keeps student course access intact.'}
            </p>
          </div>

          {!confirmClearIncome && (income.totalCount > 0 || (payments || []).some((p) => p.status !== 'pending')) && (
            <button
              type="button"
              onClick={() => setConfirmClearIncome(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/70 text-xs font-semibold cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'حذف سجل الدخل' : 'Clear Income Log'}</span>
            </button>
          )}
        </div>

        {confirmClearIncome && (
          <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/30 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="font-semibold text-rose-900 dark:text-rose-200">
              {lang === 'ar'
                ? 'هل تريد حذف سجل الدخل والمدفوعات السابقة وتصفير الدخل اليومي والشهري؟ ستظل دورات الطلاب المشتركين مفتوحة لهم.'
                : 'Clear completed income records and reset daily/monthly totals to 0? Active student course enrollments will NOT be revoked.'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={clearingIncome}
                onClick={handleClearIncomeLog}
                className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer disabled:opacity-60"
              >
                {clearingIncome ? '...' : lang === 'ar' ? 'تأكيد حذف سجل الدخل' : 'Confirm Clear'}
              </button>
              <button
                type="button"
                disabled={clearingIncome}
                onClick={() => setConfirmClearIncome(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <CalendarDays className="w-4 h-4" />
              <span>{lang === 'ar' ? 'الدخل اليومي (اليوم)' : 'Daily Income (Today)'}</span>
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {income.dailyIncome.toLocaleString()} {labels.egp}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
              {lang === 'ar' ? `${income.dailyCount} عملية دفع مقبولة اليوم` : `${income.dailyCount} approved today`}
            </div>
          </div>

          <div className="p-4 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/20">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300">
              <CalendarRange className="w-4 h-4" />
              <span>{lang === 'ar' ? 'الدخل الشهري (هذا الشهر)' : 'Monthly Income (This Month)'}</span>
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {income.monthlyIncome.toLocaleString()} {labels.egp}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
              {lang === 'ar' ? `${income.monthlyCount} عملية دفع هذا الشهر` : `${income.monthlyCount} approved this month`}
            </div>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {lang === 'ar' ? 'إجمالي الدخل المسجل' : 'Total Recorded Income'}
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {income.totalIncome.toLocaleString()} {labels.egp}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
              {lang === 'ar' ? `${income.totalCount} عملية إجمالاً` : `${income.totalCount} approved total`}
            </div>
          </div>
        </div>

        {((income?.dailyBreakdown || []).length > 0 || (income?.monthlyBreakdown || []).length > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                {lang === 'ar' ? 'تفصيل الدخل اليومي (آخر الأيام)' : 'Daily Income Breakdown'}
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-44 overflow-y-auto text-xs">
                {(income.dailyBreakdown || []).map((d) => (
                  <div key={d.day} className="py-2 flex items-center justify-between tabular-nums">
                    <span className="font-mono text-slate-600 dark:text-slate-300" dir="ltr">
                      {d.day}
                    </span>
                    <span className="font-bold text-emerald-700 dark:text-emerald-400">
                      {d.total.toLocaleString()} {labels.egp} ({d.count})
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                {lang === 'ar' ? 'تفصيل الدخل الشهري' : 'Monthly Income Breakdown'}
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-44 overflow-y-auto text-xs">
                {(income.monthlyBreakdown || []).map((m) => (
                  <div key={m.month} className="py-2 flex items-center justify-between tabular-nums">
                    <span className="font-mono text-slate-600 dark:text-slate-300" dir="ltr">
                      {m.month}
                    </span>
                    <span className="font-bold text-blue-700 dark:text-blue-400">
                      {m.total.toLocaleString()} {labels.egp} ({m.count})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Discount / Promo Codes Manager */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Tag className="w-5 h-5 text-[#F97316]" />
              <span>{lang === 'ar' ? 'أكواد الخصم (الكوبونات)' : 'Discount & Promo Codes'}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'ar'
                ? 'أنشئ أكواد خصم بنسبة مئوية أو مبلغ ثابت لدورة محددة أو لجميع الدورات المدفوعة.'
                : 'Create percentage or fixed-amount promo codes for specific courses or all paid courses.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowCreateForm((v) => !v);
              if (!showCreateForm && !newCode) {
                setNewCode(generateRandomCode());
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F97316] hover:bg-orange-600 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{showCreateForm ? (lang === 'ar' ? 'إغلاق النموذج' : 'Close Form') : lang === 'ar' ? 'إنشاء كود خصم' : 'New Discount Code'}</span>
          </button>
        </div>

        {showCreateForm && (
          <form
            onSubmit={handleCreateDiscountCode}
            className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  {lang === 'ar' ? 'كود الخصم' : 'Promo Code'}
                </label>
                <div className="flex gap-1.5">
                  <input
                    required
                    dir="ltr"
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
                    placeholder="SAVE20"
                    maxLength={32}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono font-bold uppercase"
                  />
                  <button
                    type="button"
                    onClick={() => setNewCode(generateRandomCode())}
                    title={lang === 'ar' ? 'توليد كود عشوائي' : 'Generate random code'}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                  >
                    <Shuffle className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  {lang === 'ar' ? 'نوع الخصم' : 'Discount Type'}
                </label>
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value === 'fixed' ? 'fixed' : 'percent')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium"
                >
                  <option value="percent">{lang === 'ar' ? 'نسبة مئوية (%)' : 'Percentage (%)'}</option>
                  <option value="fixed">{lang === 'ar' ? `مبلغ ثابت (${labels.egp})` : `Fixed Amount (${labels.egp})`}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  {newType === 'percent'
                    ? lang === 'ar'
                      ? 'نسبة الخصم (1 - 100%)'
                      : 'Discount % (1 - 100)'
                    : lang === 'ar'
                      ? `قيمة الخصم (${labels.egp})`
                      : `Discount Amount (${labels.egp})`}
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={newType === 'percent' ? 100 : undefined}
                  step="any"
                  dir="ltr"
                  value={newValue}
                  onChange={(e) => setNewValue(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  {lang === 'ar' ? 'ينطبق على' : 'Applies To'}
                </label>
                <select
                  value={newCourseId}
                  onChange={(e) => setNewCourseId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                >
                  <option value="">{lang === 'ar' ? 'جميع الدورات المدفوعة' : 'All Paid Courses'}</option>
                  {paidCourses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {(lang === 'ar' ? c.title_ar : c.title_en) || c.title_en} ({c.effective_price} {labels.egp})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  {lang === 'ar' ? 'الحد الأقصى للاستخدام (اختياري)' : 'Max Uses (Optional)'}
                </label>
                <input
                  type="number"
                  min={1}
                  dir="ltr"
                  value={newMaxUses}
                  onChange={(e) => setNewMaxUses(e.target.value)}
                  placeholder={lang === 'ar' ? 'غير محدود' : 'Unlimited'}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  {lang === 'ar' ? 'تاريخ الانتهاء (اختياري)' : 'Expiration Date (Optional)'}
                </label>
                <input
                  type="datetime-local"
                  dir="ltr"
                  value={newExpiresAt}
                  onChange={(e) => setNewExpiresAt(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={creatingCode}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{creatingCode ? '...' : lang === 'ar' ? 'حفظ وتفعيل الكود' : 'Create Code'}</span>
              </button>
            </div>
          </form>
        )}

        {discountCodes.length === 0 ? (
          <div className="text-center py-6 text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
            {lang === 'ar'
              ? 'لا توجد أكواد خصم مسجلة بعد. اضغط "إنشاء كود خصم" لإضافة أول كوبون.'
              : 'No discount codes created yet. Click "New Discount Code" to add one.'}
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-xs sm:text-sm text-start">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="p-3 text-start font-semibold">{lang === 'ar' ? 'الكود' : 'Code'}</th>
                  <th className="p-3 text-start font-semibold">{lang === 'ar' ? 'قيمة الخصم' : 'Discount'}</th>
                  <th className="p-3 text-start font-semibold">{lang === 'ar' ? 'النطاق' : 'Scope'}</th>
                  <th className="p-3 text-start font-semibold">{lang === 'ar' ? 'الاستخدام' : 'Usage'}</th>
                  <th className="p-3 text-start font-semibold">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                  <th className="p-3 text-end font-semibold">{lang === 'ar' ? 'إجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {discountCodes.map((dc) => {
                  const isExpired = dc.expires_at ? new Date(dc.expires_at).getTime() <= Date.now() : false;
                  const isExhausted = dc.max_uses !== null && dc.used_count >= dc.max_uses;
                  return (
                    <tr key={dc.id}>
                      <td className="p-3">
                        <div className="inline-flex items-center gap-2">
                          <code className="font-mono font-bold text-slate-900 dark:text-white" dir="ltr">
                            {dc.code}
                          </code>
                          <button
                            type="button"
                            onClick={() => handleCopyCode(dc.id, dc.code)}
                            title={lang === 'ar' ? 'نسخ الكود' : 'Copy'}
                            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                          >
                            {copiedCodeId === dc.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </td>
                      <td className="p-3 font-bold text-[#F97316] tabular-nums">
                        {dc.discount_type === 'percent' ? `${dc.discount_value}%` : `${dc.discount_value} ${labels.egp}`}
                      </td>
                      <td className="p-3 text-xs text-slate-600 dark:text-slate-300">
                        {dc.course_id
                          ? (lang === 'ar' ? dc.course_title_ar : dc.course_title_en) || `#${dc.course_id}`
                          : lang === 'ar'
                            ? 'جميع الدورات المدفوعة'
                            : 'All Paid Courses'}
                        {dc.expires_at && (
                          <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                            {lang === 'ar' ? 'ينتهي:' : 'Expires:'}{' '}
                            {new Date(dc.expires_at).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US')}
                          </div>
                        )}
                      </td>
                      <td className="p-3 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300" dir="ltr">
                        {dc.used_count} / {dc.max_uses ?? '∞'}
                      </td>
                      <td className="p-3 text-xs font-semibold">
                        {!dc.is_active ? (
                          <span className="text-slate-400">{lang === 'ar' ? 'متوقف' : 'Paused'}</span>
                        ) : isExpired ? (
                          <span className="text-rose-600">{lang === 'ar' ? 'منتهي الصلاحية' : 'Expired'}</span>
                        ) : isExhausted ? (
                          <span className="text-amber-600">{lang === 'ar' ? 'مكتمل الاستخدام' : 'Limit Reached'}</span>
                        ) : (
                          <span className="text-emerald-600">{lang === 'ar' ? 'مفعّل' : 'Active'}</span>
                        )}
                      </td>
                      <td className="p-3 text-end">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleToggleCode(dc.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Power className="w-3.5 h-3.5" />
                            <span>{dc.is_active ? (lang === 'ar' ? 'إيقاف' : 'Pause') : lang === 'ar' ? 'تفعيل' : 'Enable'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCode(dc.id)}
                            title={lang === 'ar' ? 'حذف' : 'Delete'}
                            className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Payment Verification Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {lang === 'ar' ? 'مراجعة طلبات الدفع وإثباتات التحويل' : 'Payment Verification & Approvals'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {lang === 'ar'
                ? `بانتظار التأكيد والموافقة: ${pendingCount} طلب`
                : `Pending verification: ${pendingCount}`}
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', lang === 'ar' ? 'الكل' : 'All'],
                ['pending', lang === 'ar' ? 'قيد المراجعة' : 'Pending'],
                ['approved', lang === 'ar' ? 'تمت الموافقة' : 'Approved'],
                ['rejected', lang === 'ar' ? 'مرفوض' : 'Rejected'],
              ] as const
            ).map(([f, label]) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  filter === f
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {(filtered || []).length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            {lang === 'ar' ? 'لا توجد طلبات دفع في هذا القسم.' : 'No payment requests found.'}
          </p>
        ) : (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-xs sm:text-sm text-start">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="p-3.5 text-start font-semibold">{lang === 'ar' ? 'الطالب' : 'Student'}</th>
                  <th className="p-3.5 text-start font-semibold">{lang === 'ar' ? 'الدورة والمبلغ' : 'Course & Amount'}</th>
                  <th className="p-3.5 text-start font-semibold">{lang === 'ar' ? 'حساب / رقم المحوّل' : 'Sender Account'}</th>
                  <th className="p-3.5 text-start font-semibold">{lang === 'ar' ? 'إثبات الدفع (الصورة)' : 'Proof Screenshot'}</th>
                  <th className="p-3.5 text-start font-semibold">{lang === 'ar' ? 'التحقق والموافقة' : 'Approval'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(filtered || []).map((p) => (
                  <tr key={p.id}>
                    <td className="p-3.5">
                      <div className="font-semibold text-slate-900 dark:text-white">{p.student_name}</div>
                      <div className="text-xs text-slate-500 font-mono" dir="ltr">
                        {p.student_phone || (p.student_email?.endsWith('@phone.local') ? '' : p.student_email)}
                      </div>
                    </td>
                    <td className="p-3.5 font-medium">
                      <div>{lang === 'ar' ? p.course_title_ar : p.course_title_en}</div>
                      <div className="text-xs text-blue-600 dark:text-blue-400 tabular-nums">
                        {p.amount} {labels.egp}
                        {p.discount_code ? (
                          <span className="text-slate-500 dark:text-slate-400 font-normal">
                            {' '}
                            · <span className="font-mono text-[#F97316]">{p.discount_code}</span> (-{p.discount_amount || 0}{' '}
                            {labels.egp})
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="p-3.5 text-xs">
                      <div className="font-semibold">{p.method === 'vodafone_cash' ? labels.vodafoneCash : labels.instapay}</div>
                      {p.sender_account ? (
                        <div className="font-mono text-slate-700 dark:text-slate-300 mt-0.5" dir="ltr">
                          {p.sender_account}
                        </div>
                      ) : (
                        <div className="text-slate-400 italic mt-0.5">
                          {lang === 'ar' ? 'أُرسلت الصورة فقط' : 'Screenshot only'}
                        </div>
                      )}
                    </td>
                    <td className="p-3.5">
                      {p.screenshot_data ? (
                        <button
                          type="button"
                          onClick={() => {
                            setInspectItem(p);
                            setAdminNote(p.admin_note || '');
                          }}
                          className="inline-flex items-center gap-2 p-1.5 pe-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <img
                            src={p.screenshot_data}
                            alt="Proof thumbnail"
                            className="w-10 h-10 rounded object-cover border border-slate-200 dark:border-slate-700"
                          />
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400">
                            <Eye className="w-3.5 h-3.5" />
                            <span>{lang === 'ar' ? 'فحص الصورة' : 'Inspect'}</span>
                          </span>
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">-</span>
                      )}
                    </td>
                    <td className="p-3.5">
                      {p.status === 'pending' ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleReview(p.id, 'approved')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{lang === 'ar' ? 'موافقة وتفعيل' : 'Approve'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReview(p.id, 'rejected')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>{lang === 'ar' ? 'رفض' : 'Reject'}</span>
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          <span className={`text-xs font-semibold ${p.status === 'approved' ? 'text-emerald-600' : 'text-rose-600'}`}>
                            {p.status === 'approved'
                              ? lang === 'ar'
                                ? 'تمت الموافقة'
                                : 'Approved'
                              : lang === 'ar'
                                ? 'مرفوض'
                                : 'Rejected'}
                          </span>
                          {p.admin_note && <div className="text-[11px] text-slate-500">{p.admin_note}</div>}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Full Proof Inspection & Approval Modal */}
      {inspectItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {lang === 'ar' ? 'التحقق من إثبات الدفع' : 'Verify Transfer Proof'} — {inspectItem.student_name}
                </h3>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                  <span>{lang === 'ar' ? inspectItem.course_title_ar : inspectItem.course_title_en}</span>
                  <span>·</span>
                  <span className="font-bold text-blue-600 dark:text-blue-400">
                    {inspectItem.amount} {labels.egp}
                  </span>
                  {inspectItem.discount_code && (
                    <>
                      <span>·</span>
                      <span className="font-mono text-[#F97316]">
                        {inspectItem.discount_code} (-{inspectItem.discount_amount || 0} {labels.egp})
                      </span>
                    </>
                  )}
                  <span>·</span>
                  <span>{inspectItem.method === 'vodafone_cash' ? labels.vodafoneCash : labels.instapay}</span>
                  {inspectItem.sender_account && (
                    <>
                      <span>·</span>
                      <span className="font-mono font-semibold text-slate-800 dark:text-slate-200" dir="ltr">
                        {lang === 'ar' ? 'من:' : 'From:'} {inspectItem.sender_account}
                      </span>
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectItem(null)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                {lang === 'ar' ? 'إغلاق' : 'Close'}
              </button>
            </div>

            <div className="rounded-xl bg-slate-100 dark:bg-slate-950 p-3 border border-slate-200 dark:border-slate-800">
              <img
                src={inspectItem.screenshot_data}
                alt="Payment proof"
                className="max-h-[55vh] mx-auto rounded-lg object-contain"
              />
            </div>

            {inspectItem.status === 'pending' && (
              <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <input
                  value={adminNote}
                  onChange={(e) => setAdminNote(e.target.value)}
                  placeholder={lang === 'ar' ? 'ملاحظة اختيارية للطالب (سبب الرفض أو رقم مرجعي)' : 'Optional admin note'}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => handleReview(inspectItem.id, 'rejected', adminNote)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>{lang === 'ar' ? 'رفض الطلب' : 'Reject'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReview(inspectItem.id, 'approved', adminNote)}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{lang === 'ar' ? 'تأكيد استلام المبلغ والموافقة' : 'Confirm & Approve'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
